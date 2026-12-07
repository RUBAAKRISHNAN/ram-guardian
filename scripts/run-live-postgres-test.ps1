$ErrorActionPreference = 'Stop'
$testExitCode = 1
$securePassword = $null
$urlPointer = [IntPtr]::Zero
$password = $null
$connectionUrl = $null
$locationPushed = $false

try {
    $securePassword = Read-Host -Prompt 'Enter the password for ram_guardian_test_user (input hidden)' -AsSecureString
    $urlPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($urlPointer)
    if ([string]::IsNullOrEmpty($password)) {
        throw 'The PostgreSQL test password cannot be empty.'
    }

    Push-Location $PSScriptRoot\..
    $locationPushed = $true
    $connectionUrl = $password | & node 'scripts/live-postgres-preflight.cjs' --build-url
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($connectionUrl)) {
        $testExitCode = if ($LASTEXITCODE -ne 0) { $LASTEXITCODE } else { 1 }
        throw 'Could not construct the PostgreSQL test URL.'
    }
    $env:RAM_GUARDIAN_TEST_DATABASE_URL = [string]$connectionUrl

    & node 'scripts/live-postgres-preflight.cjs'
    if ($LASTEXITCODE -ne 0) {
        $testExitCode = $LASTEXITCODE
        throw 'PostgreSQL connection preflight failed; the integration test was not started.'
    }

    npm run test:integration:postgres
    $testExitCode = $LASTEXITCODE
} catch {
    [Console]::Error.WriteLine("Live PostgreSQL test runner stopped: $($_.Exception.Message)")
} finally {
    if ($locationPushed) {
        Pop-Location
    }
    Remove-Item Env:RAM_GUARDIAN_TEST_DATABASE_URL -ErrorAction SilentlyContinue
    if ($urlPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($urlPointer)
    }
    if ($securePassword) {
        $securePassword.Dispose()
    }
    $password = $null
    $connectionUrl = $null
}

exit $testExitCode
