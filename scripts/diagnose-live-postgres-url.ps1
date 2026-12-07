$ErrorActionPreference = 'Stop'
$secureUrl = $null
$urlPointer = [IntPtr]::Zero
$connectionUrl = $null
$locationPushed = $false
$exitCode = 1

try {
    $secureUrl = Read-Host -Prompt 'Enter the entire PostgreSQL connection URL (input hidden)' -AsSecureString
    $urlPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureUrl)
    $connectionUrl = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($urlPointer)

    if ([string]::IsNullOrWhiteSpace($connectionUrl) -or
        $connectionUrl -notmatch '^(?i:postgresql://|postgres://)') {
        [Console]::Error.WriteLine('Enter the entire PostgreSQL connection URL, including its postgresql:// or postgres:// prefix.')
        $exitCode = 2
    } else {
        $env:RAM_GUARDIAN_TEST_DATABASE_URL = $connectionUrl

        Push-Location $PSScriptRoot\..
        $locationPushed = $true
        & node 'scripts/live-postgres-preflight.cjs' --diagnose
        $exitCode = $LASTEXITCODE
    }
} catch {
    [Console]::Error.WriteLine("PostgreSQL URL diagnostic failed: $($_.Exception.Message)")
} finally {
    if ($locationPushed) {
        Pop-Location
    }
    Remove-Item Env:RAM_GUARDIAN_TEST_DATABASE_URL -ErrorAction SilentlyContinue
    if ($urlPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($urlPointer)
    }
    if ($secureUrl) {
        $secureUrl.Dispose()
    }
    $connectionUrl = $null
}

exit $exitCode
