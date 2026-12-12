export type Backup = {
  name: string;
  kind: 'manual' | 'antes-de-importar' | 'antes-de-restaurar';
  label: string;
  createdAt: string;
  sizeBytes: number;
};

async function call<T>(path: string, method = 'GET'): Promise<T> {
  const response = await fetch(path, { method });
  const result = (await response.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!response.ok) throw new Error(result?.error ?? `Solicitud fallida (${response.status}).`);
  if (result === null) throw new Error('El backend devolvió una respuesta vacía.');
  return result;
}

const path = (name: string) => `/api/backups/${encodeURIComponent(name)}`;

export async function listBackups(): Promise<{ backups: Backup[]; folder: string }> {
  const result = await call<{
    backups: { name: string; kind: Backup['kind']; label: string; created_at: string; size_bytes: number }[];
    folder: string;
  }>('/api/backups');
  return {
    folder: result.folder,
    backups: result.backups.map((item) => ({
      name: item.name,
      kind: item.kind,
      label: item.label,
      createdAt: item.created_at,
      sizeBytes: item.size_bytes,
    })),
  };
}

export const createBackup = () => call<{ name: string }>('/api/backups', 'POST');
export const restoreBackup = (name: string) => call<{ safety: string }>(`${path(name)}/restore`, 'POST');
export const deleteBackup = (name: string) => call<{ deleted: string }>(path(name), 'DELETE');
