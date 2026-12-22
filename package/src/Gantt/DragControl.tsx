import React, { useEffect, useRef } from 'react';
import { Box } from '@mantine/core';
import { useCallbackRef } from '@mantine/hooks';

interface DragControlProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  role: 'separator' | 'slider';
  value: number;
  min: number;
  max: number;
  step: number;
  pixelsPerUnit?: number;
  onPreview?: (value: number | null) => void;
  onChange: (value: number, source: 'pointer' | 'keyboard') => void;
}

// The menu of a finger resting on the handle would cancel the drag, and so would dragging selected
// text. Chrome reports the latter on the text, not on the handle.
const keepDrag = (e: Event) => e.preventDefault();

/** Pointer capture keeps resize and progress gestures local to their handle. */
export function DragControl({
  value,
  min,
  max,
  step,
  pixelsPerUnit = 1,
  onPreview,
  onChange,
  role,
  ...props
}: DragControlProps) {
  const drag = useRef<{ x: number; value: number; id: number; next: number } | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const cancel = useCallbackRef(() => {
    drag.current = null;
    document.removeEventListener('contextmenu', keepDrag);
    document.removeEventListener('dragstart', keepDrag);
    onPreview?.(null);
  });
  // A second finger on the handle must not cancel the drag of the first.
  const cancelOwn = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) {
      cancel();
    }
  };
  // A removed handle gets no lostpointercapture, and the preview lives in the parent.
  useEffect(
    () => () => {
      if (drag.current) {
        cancel();
      }
    },
    [cancel]
  );
  return (
    <Box
      {...props}
      role={role}
      tabIndex={0}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (e.button || drag.current) {
          return;
        }
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        e.currentTarget.focus({ preventScroll: true });
        drag.current = { x: e.clientX, value, id: e.pointerId, next: value };
        document.addEventListener('contextmenu', keepDrag);
        document.addEventListener('dragstart', keepDrag);
      }}
      onPointerMove={(e) => {
        const active = drag.current;
        if (!active || active.id !== e.pointerId) {
          return;
        }
        const delta = (e.clientX - active.x) / pixelsPerUnit;
        active.next = clamp(
          active.value +
            (role === 'separator' ? Math.round(delta) : Math.round(delta / step) * step)
        );
        onPreview?.(active.next);
      }}
      onPointerUp={(e) => {
        const active = drag.current;
        if (!active || active.id !== e.pointerId) {
          return;
        }
        cancel();
        if (active.next !== active.value) {
          onChange(active.next, 'pointer');
        }
      }}
      onPointerCancel={cancelOwn}
      onLostPointerCapture={cancelOwn}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          cancel();
          return;
        }
        const next =
          e.key === 'Home'
            ? min
            : e.key === 'End'
              ? max
              : ['ArrowLeft', 'ArrowDown'].includes(e.key)
                ? clamp(value - step)
                : ['ArrowRight', 'ArrowUp'].includes(e.key)
                  ? clamp(value + step)
                  : undefined;
        if (next === undefined) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        // While a pointer drags, its release would overwrite the keyboard edit.
        if (!drag.current && next !== value) {
          onChange(next, 'keyboard');
        }
      }}
    />
  );
}
