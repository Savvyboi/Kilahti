/**
 * Small controls shared by the profile strip and the profile sheet.
 */
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Region } from '../../engine/types';
import { MAX_EXPERIENCE_YEARS, clampYears, regionLabelKey, type FieldError, type ParsedField } from './ProfileHelpers';

/** Inline error text under a field. */
export function FieldErrorText({ id, error, dateField }: { id: string; error: FieldError | 'noRate' | undefined; dateField?: boolean }) {
  const { t } = useTranslation();
  if (!error) return null;
  const key = dateField && error === 'invalid' ? 'invalidDate' : error;
  return (
    <span id={id} className="profile-err" role="alert">
      {t(`ui.profile.error.${key}`)}
    </span>
  );
}

/**
 * Number input that keeps its own text while typing and commits on blur or
 * Enter. Remount it (via `key`) when the stored value changes.
 */
export function CommitInput({
  id,
  initial,
  parse,
  onCommit,
  className = 'pinp',
  ariaLabel,
  placeholder,
}: {
  id: string;
  initial: string;
  parse: (s: string) => ParsedField;
  onCommit: (value: number | null) => void;
  className?: string;
  ariaLabel?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<FieldError | undefined>();
  const errId = `${id}-err`;
  const commit = () => {
    if (text.trim() === initial.trim()) {
      setError(undefined);
      return;
    }
    const r = parse(text);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(undefined);
    onCommit(r.value);
  };
  return (
    <span className="profile-commit">
      <input
        id={id}
        className={className}
        inputMode="decimal"
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errId : undefined}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(undefined);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape' && text !== initial) {
            e.stopPropagation();
            setText(initial);
            setError(undefined);
          }
        }}
      />
      <FieldErrorText id={errId} error={error} />
    </span>
  );
}

export function YearsStepper({ value, onChange, labelId, label }: { value: number; onChange: (n: number) => void; labelId?: string; label?: string }) {
  const { t } = useTranslation();
  return (
    <span className="step" role="group" aria-labelledby={labelId} aria-label={labelId ? undefined : label}>
      <button type="button" aria-label={t('ui.profile.less')} disabled={value <= 0} onClick={() => onChange(clampYears(value - 1))}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label={t('ui.profile.more')}
        disabled={value >= MAX_EXPERIENCE_YEARS}
        onClick={() => onChange(clampYears(value + 1))}
      >
        +
      </button>
    </span>
  );
}

export function RegionControl({ regions, value, onChange }: { regions: Region[]; value: Region; onChange: (r: Region) => void }) {
  const { t } = useTranslation();
  return (
    <span className="segc" role="group" aria-label={t('ui.profile.region')}>
      {regions.map((r) => (
        <button key={r} type="button" aria-pressed={value === r} title={t(`profile.region.${r}`)} onClick={() => onChange(r)}>
          {t(regionLabelKey(r))}
        </button>
      ))}
    </span>
  );
}

/** Generic segmented control. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <span className="segc profile-segc" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

/** Labelled text field with inline error (controlled). */
export function TextField({
  label,
  value,
  onChange,
  error,
  type = 'text',
  inputMode,
  disabled,
  placeholder,
  sans,
  hint,
}: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  error?: FieldError | 'noRate';
  type?: 'text' | 'date';
  inputMode?: 'decimal' | 'numeric' | 'search';
  disabled?: boolean;
  placeholder?: string;
  sans?: boolean;
  /** Short help text under the field. */
  hint?: string;
}) {
  const id = useId();
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errId : '', hint ? hintId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className={sans ? 'inp profile-sans' : 'inp'}
        type={type}
        inputMode={inputMode}
        autoComplete="off"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && (
        <span id={hintId} className="profile-hint">
          {hint}
        </span>
      )}
      <FieldErrorText id={errId} error={error} dateField={type === 'date'} />
    </div>
  );
}
