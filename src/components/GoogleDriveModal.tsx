import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileSpreadsheet,
  Folder,
  FolderPlus,
  HardDrive,
  LogOut,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
  Check,
} from 'lucide-react';
import { AppState, ConfirmDialogState, Lang } from '../types/app';
import { getLocalDateKey } from '../data/constants';
import { getAccessToken } from '../services/firebaseAuth';
import {
  DRIVE_FOLDER_MIME,
  DRIVE_SPREADSHEET_MIME,
  DriveFileItem,
  createDriveFolder,
  downloadDriveFileContent,
  formatDriveFileSize,
  listDriveFiles,
  renameDriveFile,
  trashDriveFile,
  uploadFileToDrive,
} from '../services/googleDrive';

interface GoogleDriveModalProps {
  isOpen: boolean;
  lang: Lang;
  userEmail?: string | null;
  canUseDrive: boolean;
  isLoggingIn: boolean;
  appState: AppState;
  onClose: () => void;
  onGoogleLogin: () => Promise<void> | void;
  onLogout: () => Promise<void> | void;
  onAuthError: (err: unknown) => void;
  onRequestConfirm: (dialog: Omit<ConfirmDialogState, 'isOpen'>) => void;
  onConnectSpreadsheet: (spreadsheetId: string, title: string) => void;
  onToast: (msgHi: string, msgEn: string) => void;
}

interface FolderCrumb {
  id: string;
  name: string;
}

export const GoogleDriveModal: React.FC<GoogleDriveModalProps> = ({
  isOpen,
  lang,
  userEmail,
  canUseDrive,
  isLoggingIn,
  appState,
  onClose,
  onGoogleLogin,
  onLogout,
  onAuthError,
  onRequestConfirm,
  onConnectSpreadsheet,
  onToast,
}) => {
  const isHi = lang === 'hi';

  const [breadcrumbs, setBreadcrumbs] = useState<FolderCrumb[]>([
    { id: 'root', name: isHi ? 'My Drive' : 'My Drive' },
  ]);
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filterType, setFilterType] = useState<
    'all' | 'folders' | 'spreadsheets' | 'csv_json'
  >('all');

  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  const [isBusyAction, setIsBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // New folder inline bar
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Inline rename state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || {
    id: 'root',
    name: 'My Drive',
  };

  const fetchFiles = useCallback(
    async (opts?: { pageToken?: string; append?: boolean }) => {
      const token = getAccessToken();
      if (!token) return;
      setIsLoading(true);
      setErrorMsg('');
      try {
        const res = await listDriveFiles(token, {
          folderId: appliedSearch ? undefined : currentFolder.id,
          searchQuery: appliedSearch || undefined,
          filterType,
          pageToken: opts?.pageToken,
          pageSize: 40,
        });
        setFiles((prev) =>
          opts?.append ? [...prev, ...res.files] : res.files
        );
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to load Google Drive files';
        setErrorMsg(msg);
        onAuthError(err);
      } finally {
        setIsLoading(false);
      }
    },
    [appliedSearch, currentFolder.id, filterType, onAuthError]
  );

  useEffect(() => {
    if (!isOpen || !canUseDrive) return;
    void fetchFiles();
  }, [isOpen, canUseDrive, fetchFiles]);

  if (!isOpen) return null;

  const hasValidSession = canUseDrive && Boolean(getAccessToken());

  const handleOpenFolder = (folder: DriveFileItem) => {
    setAppliedSearch('');
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleBreadcrumbClick = (index: number) => {
    setAppliedSearch('');
    setSearchQuery('');
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchQuery.trim());
  };

  const handleDownloadFile = async (file: DriveFileItem) => {
    const token = getAccessToken();
    if (!token) return;
    setIsBusyAction(true);
    try {
      const { blob, fileName } = await downloadDriveFileContent(token, file);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onToast(
        `फ़ाइल डाउनलोड हो गई: ${fileName}`,
        `Downloaded file: ${fileName}`
      );
    } catch (err) {
      onAuthError(err);
    } finally {
      setIsBusyAction(false);
    }
  };

  const handleRequestCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    const token = getAccessToken();
    if (!token) return;

    onRequestConfirm({
      title: isHi ? 'Google Drive में नया फ़ोल्डर बनाएं?' : 'Create Drive Folder?',
      description: isHi
        ? `क्या आप "${currentFolder.name}" में "${clean}" नाम का नया फ़ोल्डर बनाना चाहते हैं?`
        : `Confirm creating folder "${clean}" inside "${currentFolder.name}" on your Google Drive.`,
      confirmLabel: isHi ? 'हां, फ़ोल्डर बनाएं' : 'Create Folder',
      cancelLabel: isHi ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsBusyAction(true);
        try {
          await createDriveFolder(token, clean, currentFolder.id);
          setNewFolderName('');
          setShowNewFolderInput(false);
          onToast(
            `फ़ोल्डर "${clean}" बन गया`,
            `Created folder "${clean}"`
          );
          await fetchFiles();
        } catch (err) {
          onAuthError(err);
        } finally {
          setIsBusyAction(false);
        }
      },
    });
  };

  const handleRequestBackupToDrive = () => {
    const token = getAccessToken();
    if (!token) return;
    const today = getLocalDateKey();
    const fileName = `PUKHRAJ_Team_Backup_${today}.json`;

    onRequestConfirm({
      title: isHi
        ? 'Google Drive में टीम बैकअप सेव करें?'
        : 'Save Team Backup to Google Drive?',
      description: isHi
        ? `यह "${currentFolder.name}" फ़ोल्डर में "${fileName}" फ़ाइल अपलोड करेगा (${appState.leaders.length} लीडर्स, ${appState.prospects.length} प्रॉस्पेक्ट्स, ${appState.dailyLogs.length} दैनिक लॉग)।`
        : `This will upload "${fileName}" to "${currentFolder.name}" with ${appState.leaders.length} leaders, ${appState.prospects.length} prospects, and ${appState.dailyLogs.length} daily logs.`,
      confirmLabel: isHi ? 'हां, बैकअप अपलोड करें' : 'Upload Backup',
      cancelLabel: isHi ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsBusyAction(true);
        try {
          const payload = JSON.stringify(
            {
              app: 'PUKHRAJ Team',
              exportedAt: new Date().toISOString(),
              challengeStartDate: appState.challengeStartDate,
              leaders: appState.leaders,
              leaderMembers: appState.leaderMembers || {},
              prospects: appState.prospects,
              dailyLogs: appState.dailyLogs,
              memberAttendance: appState.memberAttendance || [],
              trainingRecords: appState.trainingRecords,
            },
            null,
            2
          );
          await uploadFileToDrive(token, {
            name: fileName,
            content: payload,
            mimeType: 'application/json',
            parentId: currentFolder.id,
          });
          onToast(
            `बैकअप "${fileName}" Google Drive में सेव हो गया`,
            `Saved backup "${fileName}" to Google Drive`
          );
          await fetchFiles();
        } catch (err) {
          onAuthError(err);
        } finally {
          setIsBusyAction(false);
        }
      },
    });
  };

  const handleLocalFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = '';
    if (!selected) return;
    const token = getAccessToken();
    if (!token) return;

    onRequestConfirm({
      title: isHi ? 'Google Drive पर फ़ाइल अपलोड करें?' : 'Upload File to Google Drive?',
      description: isHi
        ? `क्या आप "${selected.name}" (${formatDriveFileSize(String(selected.size))}) को "${currentFolder.name}" में अपलोड करना चाहते हैं?`
        : `Confirm uploading "${selected.name}" (${formatDriveFileSize(String(selected.size))}) into "${currentFolder.name}".`,
      confirmLabel: isHi ? 'हां, अपलोड करें' : 'Upload File',
      cancelLabel: isHi ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsBusyAction(true);
        try {
          await uploadFileToDrive(token, {
            name: selected.name,
            content: selected,
            mimeType: selected.type || 'application/octet-stream',
            parentId: currentFolder.id,
          });
          onToast(
            `"${selected.name}" Google Drive पर अपलोड हो गई`,
            `Uploaded "${selected.name}" to Google Drive`
          );
          await fetchFiles();
        } catch (err) {
          onAuthError(err);
        } finally {
          setIsBusyAction(false);
        }
      },
    });
  };

  const handleRequestRename = (file: DriveFileItem) => {
    const clean = renameDraft.trim();
    if (!clean || clean === file.name) {
      setRenamingId(null);
      return;
    }
    const token = getAccessToken();
    if (!token) return;

    onRequestConfirm({
      title: isHi ? 'फ़ाइल का नाम बदलें?' : 'Rename Drive File?',
      description: isHi
        ? `क्या आप "${file.name}" का नाम बदलकर "${clean}" करना चाहते हैं?`
        : `Confirm renaming "${file.name}" to "${clean}" in Google Drive.`,
      confirmLabel: isHi ? 'हां, नाम बदलें' : 'Confirm Rename',
      cancelLabel: isHi ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsBusyAction(true);
        try {
          await renameDriveFile(token, file.id, clean);
          setRenamingId(null);
          onToast(`नाम बदलकर "${clean}" किया गया`, `Renamed to "${clean}"`);
          await fetchFiles();
        } catch (err) {
          onAuthError(err);
        } finally {
          setIsBusyAction(false);
        }
      },
    });
  };

  const handleRequestTrash = (file: DriveFileItem) => {
    const token = getAccessToken();
    if (!token) return;

    onRequestConfirm({
      title: isHi ? 'फ़ाइल Trash में भेजें?' : 'Move File to Trash?',
      description: isHi
        ? `क्या आप वाकई "${file.name}" को Google Drive Trash में भेजना चाहते हैं?`
        : `Are you sure you want to move "${file.name}" to Google Drive Trash?`,
      confirmLabel: isHi ? 'Trash में भेजें' : 'Move to Trash',
      cancelLabel: isHi ? 'रद्द करें' : 'Cancel',
      variant: 'danger',
      onConfirm: async () => {
        setIsBusyAction(true);
        try {
          await trashDriveFile(token, file.id);
          onToast(
            `"${file.name}" Trash में भेज दी गई`,
            `Moved "${file.name}" to Trash`
          );
          await fetchFiles();
        } catch (err) {
          onAuthError(err);
        } finally {
          setIsBusyAction(false);
        }
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-amber-300 bg-[#fffdf2] text-stone-900 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-yellow-100/80 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-amber-800 shrink-0" />
            <div>
              <h3
                id="drive-modal-title"
                className="text-base font-bold text-stone-950 sm:text-lg"
              >
                {isHi
                  ? 'Google Drive — फ़ाइलें व टीम बैकअप'
                  : 'Google Drive — Files & Team Backup'}
              </h3>
              {hasValidSession && userEmail && (
                <p className="text-xs text-stone-600">{userEmail}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasValidSession && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 transition-colors hover:bg-amber-100 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{isHi ? 'साइन आउट' : 'Sign Out'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Google Drive"
              className="rounded-lg p-1.5 text-stone-600 hover:bg-amber-200/70 hover:text-stone-950"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!hasValidSession ? (
            <div className="rounded-xl border border-amber-300 bg-yellow-50 p-6 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300 bg-amber-100 text-amber-800">
                <HardDrive className="h-7 w-7" />
              </div>
              <div className="mx-auto max-w-md space-y-1.5">
                <h4 className="text-base font-bold text-stone-950">
                  {isHi
                    ? 'अपना Google Drive कनेक्ट करें'
                    : 'Connect Your Google Drive'}
                </h4>
                <p className="text-xs leading-relaxed text-stone-600">
                  {isHi
                    ? 'Google Drive से अपनी फ़ाइलें और स्प्रेडशीट देखने, अपलोड करने या PUKHRAJ Team डेटा का बैकअप सेव करने के लिए Google से साइन इन करें।'
                    : 'Sign in with Google to browse your Drive folders, open Google Sheets in the app, upload files, or save PUKHRAJ Team backups.'}
                </p>
              </div>
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={onGoogleLogin}
                  disabled={isLoggingIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isLoggingIn
                        ? isHi
                          ? 'साइन इन हो रहा है...'
                          : 'Signing in...'
                        : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusyAction}
                    onClick={handleRequestBackupToDrive}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Save className="h-4 w-4" />
                    <span>
                      {isHi
                        ? 'टीम बैकअप Drive में सेव करें'
                        : 'Backup Team Data'}
                    </span>
                  </button>

                  <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-950 transition-colors hover:bg-amber-200 whitespace-nowrap">
                    <Upload className="h-4 w-4" />
                    <span>{isHi ? 'फ़ाइल अपलोड' : 'Upload File'}</span>
                    <input
                      type="file"
                      onChange={handleLocalFileSelected}
                      disabled={isBusyAction}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={isBusyAction}
                    onClick={() => setShowNewFolderInput((v) => !v)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 transition-colors hover:bg-yellow-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    <FolderPlus className="h-4 w-4 text-amber-700" />
                    <span>{isHi ? 'नया फ़ोल्डर' : 'New Folder'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isLoading || isBusyAction}
                  onClick={() => fetchFiles()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 transition-colors hover:bg-yellow-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  />
                  <span>{isHi ? 'रिफ्रेश' : 'Refresh'}</span>
                </button>
              </div>

              {/* Create Folder Inline Box */}
              {showNewFolderInput && (
                <form
                  onSubmit={handleRequestCreateFolder}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-yellow-50 p-3"
                >
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder={
                      isHi ? 'फ़ोल्डर का नाम दर्ज करें...' : 'Enter folder name...'
                    }
                    className="min-h-[38px] flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!newFolderName.trim() || isBusyAction}
                    className="min-h-[38px] rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {isHi ? 'बनाएं' : 'Create'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewFolderInput(false);
                      setNewFolderName('');
                    }}
                    className="min-h-[38px] rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-yellow-100"
                  >
                    {isHi ? 'रद्द' : 'Cancel'}
                  </button>
                </form>
              )}

              {/* Search & Filter Controls */}
              <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-yellow-50/90 p-3 sm:flex-row sm:items-center sm:justify-between">
                <form
                  onSubmit={handleSearchSubmit}
                  className="flex flex-1 items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={
                        isHi
                          ? 'Google Drive में फ़ाइल खोजें...'
                          : 'Search Google Drive files...'
                      }
                      className="min-h-[38px] w-full rounded-lg border border-amber-300 bg-white pl-9 pr-8 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none sm:text-sm"
                    />
                    {(searchQuery || appliedSearch) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setAppliedSearch('');
                        }}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-900"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="min-h-[38px] rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-500 whitespace-nowrap"
                  >
                    {isHi ? 'खोजें' : 'Search'}
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', isHi ? 'सभी' : 'All'],
                      ['folders', isHi ? 'फ़ोल्डर' : 'Folders'],
                      ['spreadsheets', 'Sheets'],
                      ['csv_json', 'CSV / JSON'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFilterType(val)}
                      className={`min-h-[34px] rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        filterType === val
                          ? 'border-amber-600 bg-amber-300 text-stone-950'
                          : 'border-amber-300 bg-white text-stone-700 hover:bg-yellow-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Breadcrumbs */}
              <div className="flex flex-wrap items-center gap-1 text-xs font-semibold text-stone-700">
                {appliedSearch ? (
                  <span className="rounded bg-sky-100 px-2 py-1 text-sky-900">
                    {isHi
                      ? `खोज परिणाम: "${appliedSearch}"`
                      : `Search results for "${appliedSearch}"`}
                  </span>
                ) : (
                  breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={crumb.id}>
                      {idx > 0 && (
                        <ChevronRight className="h-3.5 w-3.5 text-stone-400" />
                      )}
                      <button
                        type="button"
                        onClick={() => handleBreadcrumbClick(idx)}
                        className={`rounded px-2 py-1 transition-colors ${
                          idx === breadcrumbs.length - 1
                            ? 'bg-amber-200/80 text-stone-950'
                            : 'hover:bg-yellow-100 text-stone-700'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  ))
                )}
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-rose-300 bg-rose-100 px-4 py-2.5 text-xs font-medium text-rose-800">
                  {errorMsg}
                </div>
              )}

              {/* Files Table */}
              <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-amber-200 bg-yellow-100 text-[10px] font-semibold uppercase tracking-wider text-amber-900 sm:text-xs">
                      <th className="px-4 py-2.5">
                        {isHi ? 'फ़ाइल / फ़ोल्डर नाम' : 'File / Folder Name'}
                      </th>
                      <th className="px-3 py-2.5 whitespace-nowrap">
                        {isHi ? 'अपडेट' : 'Modified'}
                      </th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">
                        {isHi ? 'आकार' : 'Size'}
                      </th>
                      <th className="px-4 py-2.5 text-right whitespace-nowrap">
                        {isHi ? 'कार्रवाई' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-200/80 bg-white">
                    {isLoading && files.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-10 text-center text-xs text-stone-500"
                        >
                          <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-amber-700" />
                          {isHi
                            ? 'Google Drive फ़ाइलें लोड हो रही हैं...'
                            : 'Loading Google Drive files...'}
                        </td>
                      </tr>
                    ) : files.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-10 text-center text-xs text-stone-500"
                        >
                          {isHi
                            ? 'इस फ़ोल्डर में कोई फ़ाइल नहीं मिली।'
                            : 'No files found in this view.'}
                        </td>
                      </tr>
                    ) : (
                      files.map((file) => {
                        const isFolder = file.mimeType === DRIVE_FOLDER_MIME;
                        const isSheet =
                          file.mimeType === DRIVE_SPREADSHEET_MIME;
                        const isRenaming = renamingId === file.id;

                        return (
                          <tr
                            key={file.id}
                            className="transition-colors hover:bg-yellow-50"
                          >
                            <td className="px-4 py-2.5">
                              {isRenaming ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={renameDraft}
                                    onChange={(e) =>
                                      setRenameDraft(e.target.value)
                                    }
                                    className="min-h-[32px] flex-1 rounded border border-amber-400 bg-white px-2.5 py-1 text-xs text-stone-900 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRequestRename(file)}
                                    aria-label="Save rename"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded bg-emerald-600 text-white hover:bg-emerald-500"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingId(null)}
                                    aria-label="Cancel rename"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-amber-300 bg-white text-stone-600 hover:bg-yellow-100"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2.5">
                                  {isFolder ? (
                                    <Folder className="h-4 w-4 shrink-0 text-amber-600" />
                                  ) : isSheet ? (
                                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" />
                                  ) : (
                                    <File className="h-4 w-4 shrink-0 text-sky-700" />
                                  )}

                                  {isFolder ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenFolder(file)}
                                      className="text-left font-semibold text-stone-900 hover:text-amber-800 hover:underline"
                                    >
                                      {file.name}
                                    </button>
                                  ) : (
                                    <span className="font-medium text-stone-900">
                                      {file.name}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="px-3 py-2.5 font-mono text-[11px] text-stone-600 whitespace-nowrap tabular-nums">
                              {file.modifiedTime
                                ? new Date(file.modifiedTime).toLocaleDateString(
                                    isHi ? 'hi-IN' : 'en-US',
                                    {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                    }
                                  )
                                : '—'}
                            </td>

                            <td className="px-3 py-2.5 text-right font-mono text-[11px] text-stone-600 whitespace-nowrap tabular-nums">
                              {isFolder ? '—' : formatDriveFileSize(file.size)}
                            </td>

                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {isSheet && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onConnectSpreadsheet(file.id, file.name);
                                      onClose();
                                    }}
                                    className="inline-flex min-h-[30px] items-center gap-1 rounded border border-emerald-400 bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900 transition-colors hover:bg-emerald-200 whitespace-nowrap"
                                  >
                                    <FileSpreadsheet className="h-3 w-3" />
                                    <span>
                                      {isHi ? 'शीट जोड़ें' : 'Use Sheet'}
                                    </span>
                                  </button>
                                )}

                                {!isFolder && (
                                  <button
                                    type="button"
                                    disabled={isBusyAction}
                                    onClick={() => handleDownloadFile(file)}
                                    title={isHi ? 'डाउनलोड करें' : 'Download'}
                                    aria-label={`Download ${file.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-amber-200 bg-yellow-50 text-sky-700 hover:border-sky-400 hover:bg-sky-50"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                  </button>
                                )}

                                {file.webViewLink && (
                                  <a
                                    href={file.webViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={
                                      isHi
                                        ? 'Google Drive में खोलें'
                                        : 'Open in Google Drive'
                                    }
                                    aria-label={`Open ${file.name} in Google Drive`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-amber-200 bg-yellow-50 text-stone-700 hover:border-amber-400 hover:bg-amber-100"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )}

                                <button
                                  type="button"
                                  disabled={isBusyAction}
                                  onClick={() => {
                                    setRenamingId(file.id);
                                    setRenameDraft(file.name);
                                  }}
                                  title={isHi ? 'नाम बदलें' : 'Rename'}
                                  aria-label={`Rename ${file.name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded border border-amber-200 bg-yellow-50 text-stone-700 hover:border-amber-400 hover:bg-amber-100"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusyAction}
                                  onClick={() => handleRequestTrash(file)}
                                  title={isHi ? 'Trash में भेजें' : 'Move to Trash'}
                                  aria-label={`Move ${file.name} to Trash`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded border border-amber-200 bg-yellow-50 text-stone-600 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {nextPageToken && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() =>
                      fetchFiles({ pageToken: nextPageToken, append: true })
                    }
                    className="min-h-[38px] rounded-lg border border-amber-300 bg-yellow-100 px-4 py-1.5 text-xs font-bold text-stone-900 hover:bg-amber-200 disabled:opacity-50"
                  >
                    {isHi ? 'और फ़ाइलें लोड करें' : 'Load More Files'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
