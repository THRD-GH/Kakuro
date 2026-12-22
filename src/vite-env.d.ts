/// <reference types="vite/client" />

interface Window {
  /** Set once the first screen is up, so the shell's safety net stands down. */
  kakuroStarted?: boolean;
  /** The shell's safety net, defined inline in index.html. */
  kakuroRescue?: (why: string) => void;
}

declare const __BUILD_COMMIT__: string;
declare const __BUILD_TIME__: string;
