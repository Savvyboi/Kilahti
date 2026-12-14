/**
 * Small pieces shared by the tools: a number input that saves on blur.
 */
import { useState } from 'react';
import { useAppStore } from '../../../store/useAppStore';
import { numberToInput } from '../ProfileHelpers';
import { parseDecimal } from '../../lib/format';

/** Number field that commits on blur / Enter. Empty commits undefined. */
export function NumField(props: {
  label: string;
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  min?: number;
  className?: string;
  hideLabel?: boolean;
}) {
  const locale = useAppStore((s) => s.locale);
  const [text, setText] = useState(() => numberToInput(props.value, locale));
  const [bad, setBad] = useState(false);
  const commit = () => {
    const raw = text.trim();
    const n = raw === '' ? undefined : parseDecimal(raw);
    if (n === null || (n !== undefined && props.min !== undefined && n < props.min)) {
      setBad(true);
      return;
    }
    setBad(false);
    if (n !== props.value) props.onCommit(n);
  };
  const input = (
    <input
      className="inp"
      inputMode="decimal"
      aria-label={props.hideLabel ? props.label : undefined}
      aria-invalid={bad || undefined}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
  if (props.hideLabel) return input;
  return (
    <label className={props.className ?? 'fld'}>
      {props.label}
      {input}
    </label>
  );
}
