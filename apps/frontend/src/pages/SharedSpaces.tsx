import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Loader2,
  LogOut,
  Mail,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  SharedSpaceDTO,
  SharedSpaceInviteResultDTO,
  SharedSpaceNodeDTO,
  SharedSpaceNodeType,
} from '@budget/shared';
import { formatSharedSpaceBytes, SHARED_SPACE_FILE_MAX_BYTES, sharedSpaceAncestors } from '@budget/shared';
import { cn } from '../lib/utils';
import { useAuthStore } from '../stores/authStore';
import {
  useAddSharedSpaceMember,
  useCreateSharedSpace,
  useCreateSharedSpaceNode,
  useDeleteSharedSpace,
  useDeleteSharedSpaceNode,
  useInviteSharedSpaceMember,
  useRemoveSharedSpaceMember,
  useRenameSharedSpace,
  useSharedSpace,
  useSharedSpaceNode,
  useSharedSpaces,
  useUpdateSharedSpaceNode,
  useUploadSharedSpaceFile,
} from '../hooks/useSharedSpaceQueries';
import { prepareSpaceFile } from '../lib/spaceFileUpload';
import { type DownloadStatus, useSpaceDownload } from '../lib/spaceDownload';
import { InviteNotice } from '../components/InviteNotice';
import { Sheet } from '../components/kitchen/Sheet';
import { childrenOf, NODE_ICON_COLORS, NODE_ICONS, nodeIcon, SpaceTree } from '../components/spaces/SpaceTree';
import { type BrowserFilter, FolderBrowser } from '../components/spaces/FolderBrowser';
import { PathTrail } from '../components/spaces/PathTrail';
import { FileViewerOverlay } from '../components/spaces/viewer/FileViewerOverlay';
import { CreateNodeSheet, EditNodeSheet, NODE_LABELS } from '../components/spaces/NodeSheets';
import { NoteEditor } from '../components/spaces/NoteEditor';
import { TodoList } from '../components/spaces/TodoList';
import { type NodeDnd, useNodeDnd } from '../components/spaces/useNodeDnd';

const LAST_SPACE_KEY = 'shared-space:last';
const TREE_KEY = 'shared-space:tree';
/** What the "Nuovo" menus offer, in order; FILE opens the file picker */
const NEW_TYPES = ['FOLDER', 'NOTE', 'TODO', 'FILE'] as const;
type CreatableType = Exclude<SharedSpaceNodeType, 'FILE'>;

interface UploadProgress {
  total: number;
  done: number;
  current: string | null;
  errors: string[];
}
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : null);
const spacePath = (spaceId: string, nodeId?: string | null) =>
  `/condivisi/${encodeURIComponent(spaceId)}${nodeId ? `/${encodeURIComponent(nodeId)}` : ''}`;

function rememberSpace(spaceId: string | null) {
  try {
    if (spaceId) localStorage.setItem(LAST_SPACE_KEY, spaceId);
    else localStorage.removeItem(LAST_SPACE_KEY);
  } catch {
    // Storage unavailable: the first space opens instead
  }
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="sm:ml-44 md:ml-48 lg:ml-52 2xl:ml-56 pb-28 sm:pb-12">
      <div className="mx-auto max-w-6xl">{children}</div>
    </div>
  );
}

export function SharedSpaces() {
  const { spaceId, nodeId } = useParams<{ spaceId: string; nodeId: string }>();
  return (
    <PageShell>{spaceId ? <SpaceView key={spaceId} spaceId={spaceId} nodeId={nodeId ?? null} /> : <SpaceIndex />}</PageShell>
  );
}

// ---------------------------------------------------------------------------
// /condivisi: open the last space, or offer to create the first one
// ---------------------------------------------------------------------------

function SpaceIndex() {
  const { data: spaces, isLoading } = useSharedSpaces();
  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (spaces && spaces.length > 0) {
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_SPACE_KEY);
    } catch {
      // ignore
    }
    const target = spaces.find((s) => s.id === last) ?? spaces[0];
    return <Navigate to={spacePath(target.id)} replace />;
  }
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Condivisi</h2>
        <p className="text-sm text-slate-500">
          Uno spazio in comune con cartelle, note e liste di cose da fare: chi inviti vede tutto e può modificare.
        </p>
      </div>
      <CreateSpaceCard />
    </div>
  );
}

function CreateSpaceCard({ onCancel }: { onCancel?: () => void }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const create = useCreateSharedSpace();
  const [name, setName] = useState('');
  const [myName, setMyName] = useState(user?.name?.split(' ')[0] ?? '');
  const [people, setPeople] = useState([{ name: '', email: '' }]);

  const filled = people.filter((p) => p.name.trim() || p.email.trim());
  const canSave = name.trim() && myName.trim() && filled.every((p) => p.name.trim() && p.email.trim());

  const submit = async () => {
    if (!canSave) return;
    const result = await create.mutateAsync({
      name: name.trim(),
      myName: myName.trim(),
      members: filled.map((p) => ({ displayName: p.name.trim(), email: p.email.trim() })),
    });
    onCancel?.();
    navigate(spacePath(result.id), { state: { invites: result.invites } });
  };

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">Nuovo spazio condiviso</h3>
        {onCancel && (
          <button type="button" onClick={onCancel} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Annulla">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      <div>
        <label className="label" htmlFor="s-name">Nome dello spazio</label>
        <input id="s-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Casa" autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="s-me">Il tuo nome nello spazio</label>
        <input id="s-me" className="input" value={myName} onChange={(e) => setMyName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <p className="label mb-0">Persone da invitare</p>
        {people.map((person, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
            <input
              className="input"
              value={person.name}
              onChange={(e) => setPeople(people.map((p, i) => (i === index ? { ...p, name: e.target.value } : p)))}
              placeholder="Nome"
              aria-label={`Nome persona ${index + 1}`}
            />
            <input
              className="input"
              type="email"
              value={person.email}
              onChange={(e) => setPeople(people.map((p, i) => (i === index ? { ...p, email: e.target.value } : p)))}
              placeholder="nome@gmail.com"
              aria-label={`Email Google persona ${index + 1}`}
            />
            {people.length > 1 && (
              <button
                type="button"
                onClick={() => setPeople(people.filter((_, i) => i !== index))}
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 justify-self-end"
                aria-label="Togli persona"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setPeople([...people, { name: '', email: '' }])}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline"
        >
          <Plus className="w-4 h-4" /> Aggiungi un'altra persona
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Ognuno riceve un'email di invito con il link: entrando con Google con quell'indirizzo vede lo spazio e può modificarlo.
        Puoi invitare altre persone dopo.
      </p>
      {create.error && <p className="text-sm text-red-600">{errorMessage(create.error)}</p>}
      <button type="button" className="btn btn-primary w-full" disabled={!canSave || create.isPending} onClick={submit}>
        {create.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
        Crea spazio
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One space: tree on the left (wide screens), folder content or open item on the right
// ---------------------------------------------------------------------------

function SpaceView({ spaceId, nodeId }: { spaceId: string; nodeId: string | null }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: space, isLoading, error } = useSharedSpace(spaceId);
  const createNode = useCreateSharedSpaceNode(spaceId);
  const updateNode = useUpdateSharedSpaceNode(spaceId);
  const deleteNode = useDeleteSharedSpaceNode(spaceId);
  const uploadFile = useUploadSharedSpaceFile(spaceId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<UploadProgress | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [creating, setCreating] = useState<CreatableType | null>(null);
  const [editing, setEditing] = useState<SharedSpaceNodeDTO | null>(null);
  const [isPeopleOpen, setIsPeopleOpen] = useState(false);
  const [invites, setInvites] = useState<SharedSpaceInviteResultDTO[]>(
    () => (location.state as { invites?: SharedSpaceInviteResultDTO[] } | null)?.invites ?? []
  );
  const [filter, setFilter] = useState<BrowserFilter>('ALL');
  // Bumped to reset the folder view (search) when its own level is tapped again
  const [browserKey, setBrowserKey] = useState(0);
  const [showTree, setShowTree] = useState(() => localStorage.getItem(TREE_KEY) !== 'hidden');
  const toggleTree = () => {
    localStorage.setItem(TREE_KEY, showTree ? 'hidden' : 'shown');
    setShowTree(!showTree);
  };
  const [moved, setMoved] = useState<{ node: SharedSpaceNodeDTO; from: string | null; to: string | null } | null>(null);

  const folderName = (folderId: string | null) =>
    folderId ? space?.nodes.find((n) => n.id === folderId)?.name ?? 'cartella' : space?.name ?? '';
  const moveNode = (node: SharedSpaceNodeDTO, to: string | null, isUndo = false) =>
    updateNode.mutate(
      { nodeId: node.id, data: { parentId: to } },
      { onSuccess: () => setMoved(isUndo ? null : { node, from: node.parentId, to }) }
    );
  const dnd = useNodeDnd(space?.nodes ?? [], (node, to) => moveNode(node, to));
  const spaceDownload = useSpaceDownload(spaceId, space?.name ?? 'Spazio', space?.nodes ?? []);

  // The "moved" notice goes away on its own
  useEffect(() => {
    if (!moved) return;
    const timer = window.setTimeout(() => setMoved(null), 6000);
    return () => window.clearTimeout(timer);
  }, [moved]);

  useEffect(() => {
    if (space) rememberSpace(space.id);
    else if (error) rememberSpace(null);
  }, [space, error]);

  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (error || !space) {
    return (
      <div className="card mx-auto max-w-xl text-center py-10">
        <FolderOpen className="w-8 h-8 mx-auto text-slate-300" />
        <p className="mt-3 font-medium text-slate-700">Spazio non disponibile</p>
        <p className="mt-1 text-sm text-slate-500">
          Forse non sei stato invitato con questo account Google, oppure lo spazio è stato eliminato.
        </p>
      </div>
    );
  }

  const current = nodeId ? space.nodes.find((n) => n.id === nodeId) ?? null : null;
  const folderId = current ? (current.type === 'FOLDER' ? current.id : current.parentId) : null;
  // A file opens over its folder; the flag lets ✕ go back instead of stacking history
  const openedFromList = Boolean((location.state as { fromList?: boolean } | null)?.fromList);
  const open = (id: string | null) =>
    navigate(spacePath(space.id, id), {
      state: space.nodes.find((n) => n.id === id)?.type === 'FILE' ? { fromList: true } : undefined,
    });
  // On a phone the trail ends at the folder under an open file, not at the file
  const trailNode =
    current?.type === 'FILE' ? (current.parentId ? space.nodes.find((n) => n.id === current.parentId) ?? null : null) : current;
  const showsFolder = !current || current.type === 'FOLDER' || current.type === 'FILE';
  const openFile = current?.type === 'FILE' ? current : null;
  const fileSiblings = openFile ? childrenOf(space.nodes, openFile.parentId).filter((n) => n.type === 'FILE') : [];
  const closeFile = () => {
    if (openedFromList) navigate(-1);
    else navigate(spacePath(space.id, openFile?.parentId ?? null), { replace: true });
  };
  const onCreate = (type: SharedSpaceNodeType) => (type === 'FILE' ? fileInput.current?.click() : setCreating(type));

  /** One at a time, so each gets its own error and the space total is checked in order */
  const uploadFiles = async (files: File[]) => {
    if (!files.length || upload?.current) return;
    const progress: UploadProgress = { total: files.length, done: 0, current: null, errors: [] };
    let lastId: string | null = null;
    for (const file of files) {
      progress.current = file.name;
      setUpload({ ...progress });
      try {
        const { id } = await uploadFile.mutateAsync(await prepareSpaceFile(file, folderId));
        lastId = id;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'caricamento non riuscito';
        progress.errors.push(message.includes(file.name) ? message : `"${file.name}": ${message}`);
      }
      progress.done += 1;
    }
    progress.current = null;
    setUpload(progress.errors.length ? { ...progress } : null);
    // A single file opens straight away; several stay in the folder list
    if (files.length === 1 && lastId) open(lastId);
  };

  return (
    <div className="space-y-4">
      <SpaceHeader space={space} onOpenPeople={() => setIsPeopleOpen(true)} onCreate={onCreate} />
      <input
        ref={fileInput}
        type="file"
        multiple
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void uploadFiles(files);
        }}
      />
      {upload && <UploadNotice upload={upload} onClose={() => setUpload(null)} />}
      {spaceDownload.status && <DownloadNotice status={spaceDownload.status} onClose={spaceDownload.dismiss} />}
      {moved && (
        <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm text-violet-900" role="status">
          <p className="min-w-0 flex-1 truncate">
            "{moved.node.name}" spostato in <strong>{folderName(moved.to)}</strong>
          </p>
          <button
            type="button"
            onClick={() => moveNode({ ...moved.node, parentId: moved.to }, moved.from, true)}
            className="text-xs font-semibold text-violet-700 hover:underline"
          >
            Annulla
          </button>
        </div>
      )}
      {updateNode.error && !editing && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{errorMessage(updateNode.error)}</p>
      )}

      {invites.map((invite) => (
        <InviteNotice
          key={invite.email}
          invite={invite}
          onClose={() => setInvites(invites.filter((i) => i.email !== invite.email))}
        />
      ))}

      <div className={cn(showTree && 'md:grid md:grid-cols-[240px_minmax(0,1fr)] md:gap-4 lg:grid-cols-[280px_minmax(0,1fr)]')}>
        <aside className={cn('hidden', showTree && 'md:block')}>
          <div className="card p-2 sticky top-4 max-h-[calc(100vh-10rem)] overflow-y-auto">
            <SpaceTree
              spaceName={space.name}
              nodes={space.nodes}
              selectedId={current?.id ?? null}
              onSelect={open}
              onDownload={(node) => void spaceDownload.download(node)}
              dnd={dnd}
            />
            <StorageMeter used={space.storageUsedBytes} max={space.storageMaxBytes} />
          </div>
        </aside>

        <section
          className={cn('min-w-0 space-y-3 rounded-2xl', isDragging && 'outline-dashed outline-2 outline-offset-4 outline-violet-400')}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDragging(false);
          }}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            setIsDragging(false);
            void uploadFiles(Array.from(e.dataTransfer.files));
          }}
        >
          <PathTrail
            className="md:hidden"
            spaceName={space.name}
            nodes={space.nodes}
            current={trailNode}
            onOpen={(id) => {
              setFilter('ALL');
              if (id === nodeId) setBrowserKey((k) => k + 1);
              else open(id);
            }}
            onEdit={trailNode ? () => setEditing(trailNode) : undefined}
            onDownload={() => void spaceDownload.download(trailNode)}
          />
          <Breadcrumb
            className="hidden md:flex"
            space={space}
            current={current}
            onOpen={open}
            onEdit={current ? () => setEditing(current) : undefined}
            dnd={dnd}
            showTree={showTree}
            onToggleTree={toggleTree}
          />
          {nodeId && !current ? (
            <div className="card text-center py-10">
              <p className="font-medium text-slate-700">Elemento non trovato</p>
              <p className="mt-1 text-sm text-slate-500">Forse qualcuno l'ha eliminato o spostato.</p>
              <button type="button" onClick={() => open(null)} className="mt-3 text-sm font-medium text-blue-600 hover:underline">
                Torna a {space.name}
              </button>
            </div>
          ) : showsFolder ? (
            <FolderBrowser
              key={browserKey}
              nodes={space.nodes}
              folderId={folderId}
              spaceName={space.name}
              filter={filter}
              onFilter={setFilter}
              onOpen={open}
              onEdit={setEditing}
              onDownload={(node) => void spaceDownload.download(node)}
              onCreate={onCreate}
              dnd={dnd}
            />
          ) : (
            <ItemPane key={current.id} spaceId={space.id} node={current} />
          )}
          {showsFolder && (
            <p className="md:hidden">
              <StorageMeter used={space.storageUsedBytes} max={space.storageMaxBytes} />
            </p>
          )}
        </section>
      </div>

      {openFile && (
        <FileViewerOverlay
          spaceId={space.id}
          node={openFile}
          siblings={fileSiblings}
          onNavigate={(id) => navigate(spacePath(space.id, id), { replace: true, state: location.state })}
          onClose={closeFile}
          onEdit={() => setEditing(openFile)}
          paused={editing !== null}
        />
      )}

      <CreateNodeSheet
        type={creating}
        parentId={folderId}
        nodes={space.nodes}
        spaceName={space.name}
        isSaving={createNode.isPending}
        error={createNode.error}
        onClose={() => {
          setCreating(null);
          createNode.reset();
        }}
        onCreate={(name) =>
          createNode.mutate(
            { type: creating!, name, parentId: folderId },
            {
              onSuccess: ({ id }) => {
                setCreating(null);
                open(id);
              },
            }
          )
        }
      />

      <EditNodeSheet
        node={editing}
        nodes={space.nodes}
        spaceName={space.name}
        isSaving={updateNode.isPending}
        isDeleting={deleteNode.isPending}
        error={updateNode.error ?? deleteNode.error}
        onClose={() => {
          setEditing(null);
          updateNode.reset();
          deleteNode.reset();
        }}
        onSave={(data) => updateNode.mutate({ nodeId: editing!.id, data }, { onSuccess: () => setEditing(null) })}
        onDelete={() => {
          const deleted = editing!;
          deleteNode.mutate(deleted.id, {
            onSuccess: () => {
              setEditing(null);
              // Leaving what was just deleted (or a folder around it): go up to its parent
              if (current && sharedSpaceAncestors(space.nodes, current.id).concat(current).some((n) => n.id === deleted.id)) {
                open(deleted.parentId);
              }
            },
          });
        }}
      />

      <PeopleSheet space={space} isOpen={isPeopleOpen} onClose={() => setIsPeopleOpen(false)} />
    </div>
  );
}

/** Space name with a switcher to the other spaces, people and "new" */
function SpaceHeader({
  space,
  onOpenPeople,
  onCreate,
}: {
  space: SharedSpaceDTO;
  onOpenPeople: () => void;
  onCreate: (type: SharedSpaceNodeType) => void;
}) {
  const navigate = useNavigate();
  const { data: spaces = [] } = useSharedSpaces();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const others = space.members.filter((m) => !m.isMe);

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="flex items-center gap-1.5 rounded-lg -ml-1 px-1 py-0.5 hover:bg-slate-100 min-w-0"
            aria-expanded={isMenuOpen}
            aria-label="Cambia spazio"
          >
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">{space.name}</h2>
            <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
          </button>
          <p className="text-xs sm:text-sm text-slate-500 truncate">
            {others.length
              ? `Condiviso con ${others.map((m) => m.displayName).join(', ')}`
              : 'Solo tu, per ora: invita qualcuno da Persone'}
          </p>
          {isMenuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setIsMenuOpen(false)} />
              <div className="absolute left-0 mt-1 w-64 bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-20">
                {spaces.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      navigate(spacePath(s.id));
                    }}
                    className={cn(
                      'w-full px-4 py-2 text-left text-sm hover:bg-slate-50 flex items-center justify-between gap-2',
                      s.id === space.id && 'bg-slate-100 font-medium'
                    )}
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="text-xs text-slate-400 shrink-0">{s.memberCount} persone</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setIsCreating(true);
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-blue-600 hover:bg-blue-50 flex items-center gap-2 border-t border-slate-100"
                >
                  <Plus className="w-4 h-4" /> Nuovo spazio
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenPeople}
            className="btn btn-secondary min-h-9 px-2.5 text-xs flex items-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Persone</span>
            <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-600">{space.members.length}</span>
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsNewOpen(!isNewOpen)}
              className="btn btn-primary min-h-9 px-3 text-xs flex items-center gap-1.5"
              aria-expanded={isNewOpen}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuovo</span>
            </button>
            {isNewOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setIsNewOpen(false)} />
                <div className="absolute right-0 mt-1 w-48 bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-20">
                  {NEW_TYPES.map((type) => {
                    const Icon = type === 'FILE' ? Upload : NODE_ICONS[type];
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => {
                          setIsNewOpen(false);
                          onCreate(type);
                        }}
                        className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 flex items-center gap-2"
                      >
                        <Icon className={cn('w-4 h-4', NODE_ICON_COLORS[type])} /> {NODE_LABELS[type].new}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {isCreating && (
        <div className="mx-auto max-w-xl">
          <CreateSpaceCard onCancel={() => setIsCreating(false)} />
        </div>
      )}
    </>
  );
}

/** Space › Folder › Sub-folder › open item, with the pencil for the current one */
function Breadcrumb({
  space,
  current,
  onOpen,
  onEdit,
  dnd,
  showTree,
  onToggleTree,
  className,
}: {
  space: SharedSpaceDTO;
  current: SharedSpaceNodeDTO | null;
  onOpen: (nodeId: string | null) => void;
  onEdit?: () => void;
  dnd: NodeDnd;
  showTree: boolean;
  onToggleTree: () => void;
  className?: string;
}) {
  const dropRing = (folderId: string | null) => dnd.isOver(folderId) && 'bg-violet-100 ring-2 ring-violet-400 text-slate-900';
  const path = current ? sharedSpaceAncestors(space.nodes, current.id) : [];
  const Icon = current ? nodeIcon(current) : FolderOpen;
  return (
    <div className={cn('flex items-center gap-2 min-w-0', className)}>
      <button
        type="button"
        onClick={onToggleTree}
        className="hidden md:block p-1.5 -ml-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        aria-label={showTree ? "Nascondi l'albero delle cartelle" : "Mostra l'albero delle cartelle"}
        title={showTree ? "Nascondi l'albero" : "Mostra l'albero"}
        aria-pressed={showTree}
      >
        {showTree ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
      </button>
      <nav aria-label="Percorso" className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-sm">
        <button
          type="button"
          onClick={() => onOpen(null)}
          {...dnd.dropProps(null)}
          className={cn('rounded px-1 hover:bg-slate-100', current ? 'text-slate-500' : 'font-semibold text-slate-900', dropRing(null))}
        >
          {space.name}
        </button>
        {path.map((folder) => (
          <span key={folder.id} className="flex items-center gap-1 min-w-0">
            <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-300" />
            <button
              type="button"
              onClick={() => onOpen(folder.id)}
              {...dnd.dropProps(folder.id)}
              className={cn('truncate rounded px-1 text-slate-500 hover:bg-slate-100', dropRing(folder.id))}
            >
              {folder.name}
            </button>
          </span>
        ))}
        {current && (
          <span className="flex items-center gap-1 min-w-0">
            <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-300" />
            <Icon className={cn('w-4 h-4 shrink-0', NODE_ICON_COLORS[current.type])} />
            <span className="truncate font-semibold text-slate-900">{current.name}</span>
          </span>
        )}
      </nav>
      {onEdit && current && (
        <button
          type="button"
          onClick={onEdit}
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label={`Rinomina, sposta o elimina ${current.name}`}
          title="Rinomina, sposta o elimina"
        >
          <Pencil className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

/** An open note or list (files open in the full-screen viewer) */
function ItemPane({ spaceId, node }: { spaceId: string; node: SharedSpaceNodeDTO }) {
  const { data: item, isLoading, error } = useSharedSpaceNode(spaceId, node.id, node.type !== 'FILE');
  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (error || !item) {
    return <p className="card text-sm text-red-600">{errorMessage(error) ?? 'Elemento non disponibile'}</p>;
  }
  return item.type === 'NOTE' ? <NoteEditor spaceId={spaceId} note={item} /> : <TodoList spaceId={spaceId} list={item} />;
}

/** How full the space is: files live in the database, so there is a cap */
function StorageMeter({ used, max }: { used: number; max: number }) {
  const ratio = Math.min(1, used / max);
  return (
    <span className="mt-2 block border-t border-slate-100 px-2 pt-2 text-[11px] text-slate-500">
      <span className="flex justify-between">
        <span>File: {formatSharedSpaceBytes(used)} di {formatSharedSpaceBytes(max)}</span>
        <span>max {formatSharedSpaceBytes(SHARED_SPACE_FILE_MAX_BYTES)} per file</span>
      </span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
        <span
          className={cn('block h-full rounded-full', ratio > 0.9 ? 'bg-red-500' : ratio > 0.7 ? 'bg-amber-500' : 'bg-violet-500')}
          style={{ width: `${Math.max(ratio * 100, used ? 2 : 0)}%` }}
        />
      </span>
    </span>
  );
}

function UploadNotice({ upload, onClose }: { upload: UploadProgress; onClose: () => void }) {
  if (upload.current) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
        <p className="min-w-0 flex-1 truncate">
          Caricamento {upload.total > 1 ? `${upload.done + 1} di ${upload.total}: ` : ''}
          {upload.current}
        </p>
      </div>
    );
  }
  const ok = upload.total - upload.errors.length;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {ok ? `${ok} ${ok === 1 ? 'file caricato' : 'file caricati'}, ` : ''}
          {upload.errors.length === 1 ? '1 non caricato' : `${upload.errors.length} non caricati`}:
        </p>
        <ul className="mt-1 list-disc pl-5 space-y-0.5">
          {upload.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      </div>
      <button type="button" onClick={onClose} className="p-1 text-amber-700 hover:text-amber-900" aria-label="Chiudi">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// People: invites, rename the space, delete or leave
// ---------------------------------------------------------------------------

function PeopleSheet({ space, isOpen, onClose }: { space: SharedSpaceDTO; isOpen: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const addMember = useAddSharedSpaceMember(space.id);
  const removeMember = useRemoveSharedSpaceMember(space.id);
  const inviteMember = useInviteSharedSpaceMember(space.id);
  const rename = useRenameSharedSpace(space.id);
  const deleteSpace = useDeleteSharedSpace();
  const [invite, setInvite] = useState<SharedSpaceInviteResultDTO | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [newName, setNewName] = useState<string | null>(null);
  const me = space.members.find((m) => m.isMe);

  const leaveOrDelete = () => {
    const done = {
      onSuccess: () => {
        rememberSpace(null);
        navigate('/condivisi', { replace: true });
      },
    };
    if (space.isOwner) {
      if (window.confirm(`Eliminare "${space.name}" con tutte le cartelle, note e liste, per tutti?`)) {
        deleteSpace.mutate(space.id, done);
      }
    } else if (me && window.confirm(`Uscire da "${space.name}"? Non vedrai più il suo contenuto.`)) {
      removeMember.mutate(me.id, done);
    }
  };

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="Persone" subtitle={space.name} icon={<Users className="w-5 h-5" />}>
      <div className="space-y-4">
        {invite && <InviteNotice invite={invite} onClose={() => setInvite(null)} />}

        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
          {space.members.map((member) => (
            <div key={member.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900 text-sm">
                  {member.displayName}
                  {member.isMe && <span className="text-slate-400 font-normal"> (io)</span>}
                  {member.isOwner && (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">creatore</span>
                  )}
                </p>
                <p className="flex items-center gap-1 truncate text-xs text-slate-500">
                  <Mail className="w-3 h-3 shrink-0" /> <span className="truncate">{member.email}</span> ·{' '}
                  {member.hasJoined ? (
                    <span className="text-emerald-600 shrink-0">ha accesso</span>
                  ) : (
                    <span className="text-amber-600 shrink-0">invitato</span>
                  )}
                </p>
              </div>
              {!member.hasJoined && (
                <button
                  type="button"
                  onClick={() => inviteMember.mutate(member.id, { onSuccess: setInvite })}
                  disabled={inviteMember.isPending}
                  className="p-2 rounded-lg text-slate-400 hover:bg-sky-50 hover:text-sky-600 disabled:opacity-50"
                  aria-label={`Reinvia invito a ${member.displayName}`}
                  title="Reinvia invito"
                >
                  {inviteMember.isPending && inviteMember.variables === member.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              )}
              {space.isOwner && !member.isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Togliere ${member.displayName} dallo spazio?`)) removeMember.mutate(member.id);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Rimuovi ${member.displayName}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        {(removeMember.error || inviteMember.error) && (
          <p className="text-sm text-red-600">{errorMessage(removeMember.error) ?? errorMessage(inviteMember.error)}</p>
        )}

        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><UserPlus className="w-4 h-4" /> Invita</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" aria-label="Nome" />
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Google" aria-label="Email Google" />
          </div>
          {addMember.error && <p className="text-sm text-red-600">{errorMessage(addMember.error)}</p>}
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={!name.trim() || !email.trim() || addMember.isPending}
            onClick={() =>
              addMember.mutate(
                { displayName: name.trim(), email: email.trim() },
                {
                  onSuccess: (result) => {
                    setName('');
                    setEmail('');
                    setInvite(result.invite);
                  },
                }
              )
            }
          >
            {addMember.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Invia invito
          </button>
          <p className="text-xs text-slate-500">
            Chi entra vede e modifica tutto lo spazio. Per condividere cose diverse con persone diverse, crea un altro spazio.
          </p>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-4">
          {newName === null ? (
            <button
              type="button"
              onClick={() => setNewName(space.name)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <Pencil className="w-4 h-4" /> Rinomina spazio
            </button>
          ) : (
            <div className="flex gap-2">
              <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="Nuovo nome" />
              <button
                type="button"
                className="btn btn-primary"
                disabled={!newName.trim() || rename.isPending}
                onClick={() => rename.mutate(newName.trim(), { onSuccess: () => setNewName(null) })}
              >
                Salva
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={leaveOrDelete}
            className="flex items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-700"
          >
            {space.isOwner ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />}
            {space.isOwner ? 'Elimina spazio' : 'Esci dallo spazio'}
          </button>
          {deleteSpace.error && <p className="text-sm text-red-600">{errorMessage(deleteSpace.error)}</p>}
        </div>
      </div>
    </Sheet>
  );
}

/** While a folder is being zipped, or when a download failed */
function DownloadNotice({ status, onClose }: { status: DownloadStatus; onClose: () => void }) {
  if (status.error) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700" role="alert">
        <p className="min-w-0 flex-1">{status.error}</p>
        <button type="button" onClick={onClose} className="rounded p-1 hover:bg-red-100" aria-label="Chiudi">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700" role="status">
      <Loader2 className="w-4 h-4 shrink-0 animate-spin text-slate-400" />
      <p className="min-w-0 flex-1 truncate">
        {status.total > 1 ? (
          <>
            Preparo <strong>{status.name}.zip</strong> · {status.done} di {status.total}
          </>
        ) : (
          <>
            Scarico <strong>{status.name}</strong>
          </>
        )}
      </p>
    </div>
  );
}
