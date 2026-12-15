import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, Upload, X, RefreshCw, Check, HardDrive } from 'lucide-react';
import { FunnelStage, Lang, Prospect, Zone } from '../types/app';
import {
  FUNNEL_STAGES,
  ZONES,
  formatLocalDateTime,
  getLocalDateKey,
} from '../data/constants';
import {
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  readSheetTabRows,
} from '../services/googleSheets';
import { getAccessToken } from '../services/firebaseAuth';
import { DriveFileItem, listDriveFiles } from '../services/googleDrive';
import { parseCsvText } from '../utils/csvParser';

interface PartnerImportModalProps {
  isOpen: boolean;
  lang: Lang;
  leaders: string[];
  activeLeader: string;
  connectedSpreadsheetId: string;
  connectedSpreadsheetTitle: string;
  canUseGoogleSheets: boolean;
  onClose: () => void;
  onNeedGoogleAuth: () => void;
  onImportComplete: (payload: {
    prospects: Prospect[];
    newLeaders: string[];
    spreadsheetId?: string;
    spreadsheetTitle?: string;
  }) => void;
}

type ColumnIndex = number | -1;

interface ColumnMapping {
  name: ColumnIndex;
  phone: ColumnIndex;
  leader: ColumnIndex;
  member: ColumnIndex;
  zone: ColumnIndex;
  stage: ColumnIndex;
  note: ColumnIndex;
}

function guessColumnMapping(headers: string[]): ColumnMapping {
  const findIdx = (patterns: RegExp[]): number =>
    headers.findIndex((h) => patterns.some((re) => re.test(h.toLowerCase())));

  let nameIdx = findIdx([
    /partner\s*name/,
    /prospect\s*name/,
    /^name$/,
    /full\s*name/,
    /नाम/,
  ]);
  if (nameIdx === -1 && headers.length > 0) {
    nameIdx = 0;
  }

  return {
    name: nameIdx,
    phone: findIdx([/phone/, /mobile/, /contact/, /whatsapp/, /number/, /मोबाइल/]),
    leader: findIdx([/^leader$/, /leader\s*name/, /upline/, /sponsor/, /team\s*leader/, /लीडर/]),
    member: findIdx([/team\s*member/, /^member$/, /member\s*name/, /person\s*name/, /सदस्य/]),
    zone: findIdx([/complete\s*plan/, /plan\s*lineup/, /connectup/, /connect/, /zone/, /category/, /done|pending/]),
    stage: findIdx([/stage/, /status/, /funnel/, /level/]),
    note: findIdx([/info/, /note/, /remark/, /comment/, /follow/]),
  };
}

export const PartnerImportModal: React.FC<PartnerImportModalProps> = ({
  isOpen,
  lang,
  leaders,
  activeLeader,
  connectedSpreadsheetId,
  connectedSpreadsheetTitle,
  canUseGoogleSheets,
  onClose,
  onNeedGoogleAuth,
  onImportComplete,
}) => {
  const isHi = lang === 'hi';
  const [sourceMode, setSourceMode] = useState<'sheet' | 'csv'>(
    canUseGoogleSheets ? 'sheet' : 'csv'
  );
  const [sheetUrlInput, setSheetUrlInput] = useState(connectedSpreadsheetId);
  const [loadedSheetId, setLoadedSheetId] = useState(connectedSpreadsheetId);
  const [loadedSheetTitle, setLoadedSheetTitle] = useState(
    connectedSpreadsheetTitle
  );
  const [availableTabs, setAvailableTabs] = useState<string[]>([]);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    name: 0,
    phone: -1,
    leader: -1,
    member: -1,
    zone: -1,
    stage: -1,
    note: -1,
  });
  const [defaultLeader, setDefaultLeader] = useState(
    activeLeader || leaders[0] || 'Atar Singh'
  );
  const [defaultStage, setDefaultStage] = useState<FunnelStage>('Name List');
  const [defaultZone, setDefaultZone] = useState<Zone>('Pending');
  const [alsoAddAsLeaders, setAlsoAddAsLeaders] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isDrivePickerOpen, setIsDrivePickerOpen] = useState(false);
  const [driveSpreadsheets, setDriveSpreadsheets] = useState<DriveFileItem[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setIsDrivePickerOpen(false);
    setDefaultLeader(activeLeader || leaders[0] || 'Atar Singh');
    if (connectedSpreadsheetId) {
      setSheetUrlInput(connectedSpreadsheetId);
      setLoadedSheetId(connectedSpreadsheetId);
      setLoadedSheetTitle(connectedSpreadsheetTitle);
    }
  }, [
    isOpen,
    activeLeader,
    leaders,
    connectedSpreadsheetId,
    connectedSpreadsheetTitle,
  ]);

  if (!isOpen) return null;

  const headers = rawRows.length > 0 ? rawRows[0] : [];
  const dataRows = rawRows.length > 1 ? rawRows.slice(1) : [];

  const loadTabsForSpreadsheet = async (rawInput: string) => {
    const token = getAccessToken();
    if (!token) {
      onNeedGoogleAuth();
      return;
    }
    const id = extractSpreadsheetId(rawInput);
    if (!id) {
      setErrorMsg(
        isHi
          ? 'कृपया सही Google Sheet URL या ID दर्ज करें।'
          : 'Please enter a valid Google Sheet URL or ID.'
      );
      return;
    }
    setIsLoading(true);
    setErrorMsg('');
    try {
      const meta = await getSpreadsheetMetadata(id, token);
      setLoadedSheetId(meta.spreadsheetId);
      setLoadedSheetTitle(meta.title);
      setAvailableTabs(meta.sheets);
      const preferred =
        meta.sheets.find((t) =>
          /partner|name\s*list|prospect/i.test(t)
        ) || meta.sheets[0] || '';
      setSelectedTab(preferred);
      if (preferred) {
        const rows = await readSheetTabRows(meta.spreadsheetId, preferred, token);
        setRawRows(rows);
        if (rows.length > 0) {
          setMapping(guessColumnMapping(rows[0]));
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to read Google Sheet'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadDriveSpreadsheets = async () => {
    const token = getAccessToken();
    if (!token) {
      onNeedGoogleAuth();
      return;
    }
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await listDriveFiles(token, {
        filterType: 'spreadsheets',
        pageSize: 25,
      });
      setDriveSpreadsheets(res.files);
      setIsDrivePickerOpen(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to list Google Drive files'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectTab = async (tabName: string) => {
    setSelectedTab(tabName);
    const token = getAccessToken();
    if (!token || !loadedSheetId || !tabName) return;
    setIsLoading(true);
    setErrorMsg('');
    try {
      const rows = await readSheetTabRows(loadedSheetId, tabName, token);
      setRawRows(rows);
      if (rows.length > 0) {
        setMapping(guessColumnMapping(rows[0]));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load tab rows'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCsvFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const text = await file.text();
      const rows = parseCsvText(text);
      if (rows.length < 2) {
        setErrorMsg(
          isHi
            ? 'CSV फ़ाइल में हेडर और कम से कम 1 पंक्ति होनी चाहिए।'
            : 'CSV file must contain a header row and at least 1 data row.'
        );
        return;
      }
      setRawRows(rows);
      setMapping(guessColumnMapping(rows[0]));
    } catch {
      setErrorMsg(
        isHi ? 'CSV फ़ाइल पढ़ने में त्रुटि।' : 'Could not read CSV file.'
      );
    }
  };

  const handleConfirmImport = () => {
    if (mapping.name < 0 || dataRows.length === 0) return;

    const today = getLocalDateKey();
    const newLeadersSet = new Set<string>();
    const importedProspects: Prospect[] = [];

    dataRows.forEach((row, idx) => {
      const partnerName = (row[mapping.name] || '').trim();
      if (!partnerName) return;

      const phoneVal =
        mapping.phone >= 0 ? (row[mapping.phone] || '').trim() : '';
      const leaderVal =
        mapping.leader >= 0 && (row[mapping.leader] || '').trim()
          ? (row[mapping.leader] || '').trim()
          : defaultLeader;
      const memberVal =
        mapping.member >= 0 ? (row[mapping.member] || '').trim() : '';

      if (leaderVal && !leaders.includes(leaderVal)) {
        newLeadersSet.add(leaderVal);
      }
      if (alsoAddAsLeaders && !leaders.includes(partnerName)) {
        newLeadersSet.add(partnerName);
      }

      const rawZone =
        mapping.zone >= 0 ? (row[mapping.zone] || '').trim() : '';
      const matchedZone =
        ZONES.find((z) => z.toLowerCase() === rawZone.toLowerCase()) ||
        defaultZone;

      const rawStage =
        mapping.stage >= 0 ? (row[mapping.stage] || '').trim() : '';
      const matchedStage =
        FUNNEL_STAGES.find(
          (s) => s.toLowerCase() === rawStage.toLowerCase()
        ) || defaultStage;

      const noteVal =
        mapping.note >= 0 ? (row[mapping.note] || '').trim() : '';

      const nowTime = formatLocalDateTime();
      importedProspects.push({
        id: `imp_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
        leader: leaderVal,
        member: memberVal || undefined,
        name: partnerName,
        phone: phoneVal || '—',
        zone: matchedZone,
        stage: matchedStage,
        note: noteVal,
        updatedAt: today,
        connectupAt: nowTime,
      });
    });

    if (importedProspects.length === 0) {
      setErrorMsg(
        isHi
          ? 'आयात करने के लिए कोई मान्य नाम नहीं मिला।'
          : 'No valid partner names found to import.'
      );
      return;
    }

    onImportComplete({
      prospects: importedProspects,
      newLeaders: Array.from(newLeadersSet),
      spreadsheetId: loadedSheetId || undefined,
      spreadsheetTitle: loadedSheetTitle || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-amber-300 bg-[#fffdf2] text-stone-900 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-amber-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
            <h3 id="import-modal-title" className="text-lg font-bold text-stone-950">
              {isHi
                ? 'पार्टनर नाम सूची अपलोड / इम्पोर्ट करें'
                : 'Upload / Import Partner Name List'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-yellow-100 hover:text-stone-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Source Selector */}
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-amber-200 bg-yellow-100/80 p-1">
            <button
              type="button"
              onClick={() => setSourceMode('sheet')}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                sourceMode === 'sheet'
                  ? 'bg-emerald-600 text-white'
                  : 'text-stone-700 hover:bg-amber-200/60'
              }`}
            >
              {isHi ? 'Google Sheet टैब से लें' : 'From Google Sheet Tab'}
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('csv')}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                sourceMode === 'csv'
                  ? 'bg-emerald-600 text-white'
                  : 'text-stone-700 hover:bg-amber-200/60'
              }`}
            >
              {isHi ? 'CSV फ़ाइल अपलोड करें' : 'Upload CSV File'}
            </button>
          </div>

          {sourceMode === 'sheet' ? (
            <div className="space-y-3">
              {!canUseGoogleSheets ? (
                <div className="rounded-lg border border-amber-300 bg-amber-100 p-4 text-sm text-amber-950 space-y-3">
                  <p>
                    {isHi
                      ? 'Google Drive या Sheet से पढ़ने के लिए Google में साइन इन करें।'
                      : 'Sign in with Google first to pick a Spreadsheet from Drive or load Sheet tabs.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNeedGoogleAuth();
                    }}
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
                        Sign in with Google
                      </span>
                    </div>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={sheetUrlInput}
                      onChange={(e) => setSheetUrlInput(e.target.value)}
                      placeholder={
                        isHi
                          ? 'Google Sheet URL या ID पेस्ट करें...'
                          : 'Paste Google Sheet URL or ID...'
                      }
                      className="min-h-[42px] flex-1 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={handleLoadDriveSpreadsheets}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-200 disabled:opacity-50 whitespace-nowrap"
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>{isHi ? 'Drive से चुनें' : 'Pick from Drive'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isLoading || !sheetUrlInput.trim()}
                      onClick={() => loadTabsForSpreadsheet(sheetUrlInput)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap"
                    >
                      {isLoading && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                      <span>{isHi ? 'टैब लोड करें' : 'Load Tabs'}</span>
                    </button>
                  </div>

                  {isDrivePickerOpen && (
                    <div className="rounded-lg border border-amber-300 bg-yellow-50 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-800">
                          {isHi
                            ? 'Google Drive में मिली Spreadsheets:'
                            : 'Google Sheets in your Drive:'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsDrivePickerOpen(false)}
                          className="text-xs font-semibold text-stone-600 hover:text-stone-900"
                        >
                          {isHi ? 'बंद करें' : 'Close'}
                        </button>
                      </div>
                      {driveSpreadsheets.length === 0 ? (
                        <p className="text-xs text-stone-500">
                          {isHi
                            ? 'Drive में कोई Google Sheet नहीं मिली।'
                            : 'No Google Sheets found in your Drive.'}
                        </p>
                      ) : (
                        <div className="max-h-40 space-y-1 overflow-y-auto">
                          {driveSpreadsheets.map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() => {
                                setSheetUrlInput(file.id);
                                setIsDrivePickerOpen(false);
                                void loadTabsForSpreadsheet(file.id);
                              }}
                              className="flex w-full items-center justify-between rounded-md border border-amber-200 bg-white px-3 py-2 text-left text-xs font-semibold text-stone-800 hover:border-emerald-400 hover:bg-emerald-50"
                            >
                              <span className="flex items-center gap-2 truncate">
                                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                                <span className="truncate">{file.name}</span>
                              </span>
                              <span className="ml-2 shrink-0 text-[11px] font-bold text-emerald-700">
                                {isHi ? 'चुनें' : 'Select'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {availableTabs.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-stone-600">
                        {isHi
                          ? `शीट चुनें (${loadedSheetTitle})`
                          : `Select Sheet Tab (${loadedSheetTitle})`}
                      </label>
                      <select
                        value={selectedTab}
                        onChange={(e) => handleSelectTab(e.target.value)}
                        className="mt-1.5 min-h-[42px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
                      >
                        {availableTabs.map((tab) => (
                          <option key={tab} value={tab}>
                            {tab}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-amber-300 bg-yellow-50 p-6 text-center hover:border-emerald-500">
              <Upload className="h-6 w-6 text-emerald-700" />
              <span className="text-sm font-semibold text-stone-800">
                {isHi
                  ? 'Google Sheet से डाउनलोड की गई .csv फ़ाइल चुनें'
                  : 'Choose a .csv file exported from Google Sheets'}
              </span>
              <span className="text-xs text-stone-600">
                Columns: SN, Name, Mobile, Connectup, Info (or Leader, Stage)
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileChange}
                className="hidden"
              />
            </label>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-300 bg-rose-100 px-4 py-2.5 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Column Mapping & Preview */}
          {headers.length > 0 && (
            <div className="space-y-4 border-t border-amber-200 pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-stone-900">
                  {isHi
                    ? `कॉलम मैपिंग (${dataRows.length} पंक्तियाँ मिलीं)`
                    : `Column Mapping (${dataRows.length} rows found)`}
                </h4>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(
                  [
                    ['name', isHi ? 'पार्टनर नाम *' : 'Partner Name *'],
                    ['phone', isHi ? 'मोबाइल नंबर' : 'Mobile / Phone'],
                    ['leader', isHi ? 'लीडर कॉलम' : 'Leader Column'],
                    ['member', isHi ? 'टीम सदस्य कॉलम' : 'Team Member'],
                    ['zone', 'Connectup (Done/Pending)'],
                    ['stage', 'Stage'],
                    ['note', isHi ? 'नोट' : 'Note'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="block text-xs text-stone-600">{label}</label>
                    <select
                      value={mapping[key]}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [key]: Number(e.target.value),
                        }))
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                    >
                      {key !== 'name' && (
                        <option value={-1}>
                          {isHi ? '— कोई नहीं —' : '— None —'}
                        </option>
                      )}
                      {headers.map((h, idx) => (
                        <option key={`${h}-${idx}`} value={idx}>
                          {h || `Column ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {/* Defaults */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs text-stone-600">
                    {isHi ? 'डिफ़ॉल्ट लीडर' : 'Default Leader'}
                  </label>
                  <select
                    value={defaultLeader}
                    onChange={(e) => setDefaultLeader(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                  >
                    {leaders.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-stone-600">
                    {isHi ? 'डिफ़ॉल्ट Connectup' : 'Default Connectup'}
                  </label>
                  <select
                    value={defaultZone}
                    onChange={(e) => setDefaultZone(e.target.value as Zone)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                  >
                    {ZONES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-stone-600">
                    {isHi ? 'डिफ़ॉल्ट Stage' : 'Default Stage'}
                  </label>
                  <select
                    value={defaultStage}
                    onChange={(e) =>
                      setDefaultStage(e.target.value as FunnelStage)
                    }
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                  >
                    {FUNNEL_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={alsoAddAsLeaders}
                  onChange={(e) => setAlsoAddAsLeaders(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>
                  {isHi
                    ? 'इन पार्टनर नामों को Team Leaders सूची में भी जोड़ें'
                    : 'Also add imported Partner names to the Team Leaders list'}
                </span>
              </label>

              {/* Preview Table (first 5 rows) */}
              <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-amber-200 bg-yellow-100 text-amber-900">
                      <th className="px-3 py-2 text-left">Partner Name</th>
                      <th className="px-3 py-2 text-left">Mobile</th>
                      <th className="px-3 py-2 text-left">Leader</th>
                      <th className="px-3 py-2 text-left">Team Member</th>
                      <th className="px-3 py-2 text-left">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-200/80 bg-white">
                    {dataRows.slice(0, 5).map((r, idx) => {
                      const rowLeader =
                        mapping.leader >= 0 && r[mapping.leader]
                          ? r[mapping.leader]
                          : defaultLeader;
                      const rowMember =
                        mapping.member >= 0 && r[mapping.member]
                          ? r[mapping.member]
                          : rowLeader;
                      return (
                        <tr key={idx} className="text-stone-800">
                          <td className="px-3 py-2 font-medium text-stone-900">
                            {r[mapping.name] || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums">
                            {mapping.phone >= 0 ? r[mapping.phone] || '—' : '—'}
                          </td>
                          <td className="px-3 py-2">{rowLeader}</td>
                          <td className="px-3 py-2">{rowMember}</td>
                          <td className="px-3 py-2">
                            {mapping.stage >= 0 && r[mapping.stage]
                              ? r[mapping.stage]
                              : defaultStage}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-amber-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-yellow-100 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-amber-200"
          >
            {isHi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={dataRows.length === 0 || mapping.name < 0}
            onClick={handleConfirmImport}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>
              {isHi
                ? `सूची में जोड़ें (${dataRows.length})`
                : `Import Partner List (${dataRows.length})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
