/** Every print frame the app builds (components/print): the page may call print() on it and open the print dialog; scripts never run inside it. */
export const PRINT_FRAME_SANDBOX="allow-same-origin allow-modals";
