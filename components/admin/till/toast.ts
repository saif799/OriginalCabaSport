import { toast as sonner, type ExternalToast } from "sonner";

/**
 * The Till's toasts go to its own Toaster (`TillScreen`), at the top of the
 * screen: the app-wide one sits bottom-right, right on top of Confirm.
 */
export const TILL_TOASTER = "till";

type Message = Parameters<typeof sonner>[0];
const own = (data?: ExternalToast): ExternalToast => ({ ...data, toasterId: TILL_TOASTER });

export const toast = Object.assign(
  (message: Message, data?: ExternalToast) => sonner(message, own(data)),
  {
    success: (message: Message, data?: ExternalToast) => sonner.success(message, own(data)),
    error: (message: Message, data?: ExternalToast) => sonner.error(message, own(data)),
    warning: (message: Message, data?: ExternalToast) => sonner.warning(message, own(data)),
  },
);
