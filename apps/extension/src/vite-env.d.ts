/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** HTTPS origin of the production API, baked in at build time. Unset for local development builds. */
  readonly VITE_DEFAULT_SERVER_URL?: string;
}
