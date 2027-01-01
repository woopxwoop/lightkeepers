/** The parts of Tauri's global API the pages use. Each window may only call its own commands. */
type Tauri = {
  core: { invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T> };
  window?: { getCurrentWindow: () => { label: string } };
  event: {
    listen: <T>(name: string, heard: (event: { payload: T }) => void) => Promise<() => void>;
  };
};
/** Only in the app, not in the browser preview. */
export const tauri = (window as unknown as { __TAURI__: Tauri }).__TAURI__;
