import { useState } from 'react';
import NewCommuneDialog from '../../../components/NewCommuneDialog';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select';
import { comunaName, useCommunes } from '../../../data/catalog';
import type { ComunaCode } from '../../../types/dashboard';
import styles from './RouteWizard.module.css';

type Props = { comuna: ComunaCode; onChange: (comuna: ComunaCode) => void };

const ADD = '__add__';

/** Commune select in the wizard header (step 1 only), with an option to add a commune. */
export default function ComunaPicker({ comuna, onChange }: Props) {
  const communes = useCommunes();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Select
        value={comuna}
        onValueChange={(value) => {
          if (value === ADD) setAdding(true);
          else if (value && value !== comuna) onChange(value as ComunaCode);
        }}
      >
        <SelectTrigger className={styles.comunaSelect} aria-label="Comuna">
          <SelectValue>{comuna ? comunaName(comuna) : 'Elige comuna'}</SelectValue>
        </SelectTrigger>
        <SelectContent className={styles.comunaMenu} align="start" alignItemWithTrigger={false}>
          <SelectGroup>
            {communes.map(([code, name]) => (
              <SelectItem key={code} value={code}>
                {name}
              </SelectItem>
            ))}
          </SelectGroup>
          <SelectGroup>
            <SelectItem value={ADD}>Agregar comuna…</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      <NewCommuneDialog
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(code) => {
          setAdding(false);
          if (code !== comuna) onChange(code);
        }}
      />
    </>
  );
}
