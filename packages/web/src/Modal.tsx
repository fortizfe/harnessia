import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  title: string;
  /** Its buttons change with it, so the focus goes to the title. */
  phase: string;
  /** It cannot be closed while something is under way. */
  isBusy: boolean;
  onClose: () => void;
  children: ReactNode;
  actions: (close: () => void) => ReactNode;
}

/** Asks for confirmation. The browser keeps the focus in it, and gives it back at the end. */
export function Modal({ title, phase, isBusy, onClose, children, actions }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => dialog.current?.showModal(), []);
  // The buttons of the phase before are gone, and the focus would go with them.
  useEffect(() => heading.current?.focus(), [phase]);

  // Outside of the view: it stays there if the browser goes to another one.
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="modal-title"
      onClose={onClose}
      onCancel={(event) => {
        if (isBusy) event.preventDefault();
      }}
    >
      <h2 id="modal-title" ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {children}
      <div className="actions">{actions(() => dialog.current?.close())}</div>
    </dialog>,
    document.body,
  );
}
