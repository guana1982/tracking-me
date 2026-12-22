import { useCallback, useState } from 'react';
import type { SharedSpaceNodeDTO } from '@budget/shared';
import { sharedSpaceApi } from './sharedSpaceApi';
import { saveBlob } from '../components/spaces/viewer/saveBlob';

/** Files fetched at the same time while building a zip */
const PARALLEL = 4;

/** Names as they can live in a zip on Windows, macOS and phones */
const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'senza nome';

/** What a note or list becomes outside the app */
function fileNameOf(node: SharedSpaceNodeDTO): string {
  const name = safeName(node.name);
  if (node.type === 'NOTE') return /\.(md|txt)$/i.test(name) ? name : `${name}.md`;
  if (node.type === 'TODO') return /\.txt$/i.test(name) ? name : `${name}.txt`;
  return name;
}

/** "Foto.jpg" twice in a folder becomes "Foto.jpg" and "Foto (2).jpg" */
function uniqueName(taken: Set<string>, name: string): string {
  let candidate = name;
  const dot = name.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${base} (${n})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

/** A note as Markdown, a list as one line per item */
async function textOf(spaceId: string, node: SharedSpaceNodeDTO): Promise<string> {
  const item = await sharedSpaceApi.getNode(spaceId, node.id);
  if (node.type === 'NOTE') return item.content ?? '';
  return item.todos.map((t) => `[${t.done ? 'x' : ' '}] ${t.text}`).join('\n') + (item.todos.length ? '\n' : '');
}

async function blobOf(spaceId: string, node: SharedSpaceNodeDTO): Promise<Blob> {
  if (node.type === 'FILE') return sharedSpaceApi.fetchFile(spaceId, node.id);
  return new Blob([await textOf(spaceId, node)], { type: 'text/plain;charset=utf-8' });
}

export interface DownloadStatus {
  name: string;
  done: number;
  total: number;
  error: string | null;
}

/**
 * Downloads from a space: a file, note or list as itself, a folder (or the
 * whole space, with null) as a .zip with its sub-folders, files, notes (.md)
 * and lists (.txt). Built in the browser from what the member can already open.
 */
export function useSpaceDownload(spaceId: string, spaceName: string, nodes: SharedSpaceNodeDTO[]) {
  const [status, setStatus] = useState<DownloadStatus | null>(null);

  const download = useCallback(
    async (target: SharedSpaceNodeDTO | null) => {
      if (status && !status.error) return;
      if (target && target.type !== 'FOLDER') {
        setStatus({ name: target.name, done: 0, total: 1, error: null });
        try {
          saveBlob(await blobOf(spaceId, target), fileNameOf(target));
          setStatus(null);
        } catch {
          setStatus({ name: target.name, done: 0, total: 1, error: `Non sono riuscito a scaricare "${target.name}".` });
        }
        return;
      }

      const rootName = safeName(target?.name ?? spaceName);
      // Every item under the folder, with its path inside the zip
      const entries: { node: SharedSpaceNodeDTO; path: string }[] = [];
      const folders: string[] = [];
      const walk = (parentId: string | null, prefix: string) => {
        const taken = new Set<string>();
        for (const child of nodes.filter((n) => n.parentId === parentId)) {
          if (child.type === 'FOLDER') {
            const dir = `${prefix}${uniqueName(taken, safeName(child.name))}/`;
            folders.push(dir);
            walk(child.id, dir);
          } else {
            entries.push({ node: child, path: `${prefix}${uniqueName(taken, fileNameOf(child))}` });
          }
        }
      };
      walk(target?.id ?? null, `${rootName}/`);

      setStatus({ name: rootName, done: 0, total: entries.length, error: null });
      try {
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        zip.folder(`${rootName}/`);
        folders.forEach((dir) => zip.folder(dir));
        let done = 0;
        let next = 0;
        const worker = async () => {
          while (next < entries.length) {
            const entry = entries[next++];
            zip.file(entry.path, await blobOf(spaceId, entry.node));
            done += 1;
            setStatus({ name: rootName, done, total: entries.length, error: null });
          }
        };
        await Promise.all(Array.from({ length: Math.min(PARALLEL, entries.length) }, worker));
        // Most files (photos, PDFs, Office) are already compressed: store them as they are
        const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
        saveBlob(blob, `${rootName}.zip`);
        setStatus(null);
      } catch {
        setStatus({ name: rootName, done: 0, total: entries.length, error: `Non sono riuscito a preparare "${rootName}.zip". Riprova.` });
      }
    },
    [nodes, spaceId, spaceName, status]
  );

  return { download, status, dismiss: () => setStatus(null) };
}
