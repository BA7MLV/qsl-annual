/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __BUILD_ID__: string | null;
declare const __BUILD_RUN_URL__: string | null;
declare const __BUILD_COMMIT__: string | null;

interface ImportMetaEnv {
  readonly VITE_LOTW_PROXY?: string;
  readonly VITE_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
