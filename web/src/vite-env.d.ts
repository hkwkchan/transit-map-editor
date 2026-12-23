/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_MODE?: 'server' | 'static';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
