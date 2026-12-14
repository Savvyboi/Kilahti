/**
 * Switch between the people on the payroll (employer mode). Shown only when
 * there is more than one profile.
 */
import { useTranslation } from 'react-i18next';
import { listPeople } from '../../db/database';
import type { UserProfile } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import { useLiveQuery } from '../lib/useLiveQuery';
import { setActiveProfile } from '../model/actions';

const EMPTY: UserProfile[] = [];

export function PersonSwitcher() {
  const { t } = useTranslation();
  const activeId = useAppStore((s) => s.activeProfileId);
  const setActiveProfileId = useAppStore((s) => s.setActiveProfileId);
  const profiles = useLiveQuery(() => listPeople(), [], EMPTY);
  if (profiles.length < 2) return null;
  return (
    <select
      className="inp hdr-person"
      aria-label={t('ui.shell.person')}
      value={activeId ?? ''}
      onChange={(e) => {
        const id = e.target.value;
        void setActiveProfile(id).then(() => setActiveProfileId(id));
      }}
    >
      {profiles.map((p, i) => (
        <option key={p.id} value={p.id}>
          {p.displayName || t('ui.tools.empPerson', { n: i + 1 })}
        </option>
      ))}
    </select>
  );
}
