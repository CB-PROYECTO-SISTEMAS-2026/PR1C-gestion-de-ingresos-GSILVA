import { createContext, useContext, type ReactNode } from 'react';

export type ConfirmOptions = { title: string; description?: ReactNode; confirmLabel?: string; cancelLabel?: string; tone?: 'primary' | 'danger' };
export const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false);
/** Diálogo de confirmación accesible del design system (reemplaza window.confirm). */
export const useConfirm = () => useContext(ConfirmContext);
