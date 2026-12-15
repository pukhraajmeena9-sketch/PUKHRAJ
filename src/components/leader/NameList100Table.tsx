import React, { useMemo, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { FunnelStage, Lang, Prospect, Zone } from '../../types/app';
import { formatLocalDateTime } from '../../data/constants';

interface NameListRowProps {
  sn: number;
  prospect: Prospect | null;
  isHi: boolean;
  onUpdateProspectDetails: (
    prospectId: string,
    updates: { name?: string; phone?: string; note?: string }
  ) => void;
  onUpsertSlotProspect: (
    slotNumber: number,
    updates: {
      name?: string;
      phone?: string;
      zone?: Zone;
      note?: string;
      connectupAt?: string;
    }
  ) => void;
  onUpdateConnectup: (prospectId: string, zone: Zone) => void;
  onPromotePositive: (prospectId: string) => void;
  onDeleteProspect: (prospectId: string) => void;
  onOpenNoteDialog: (prospect: Prospect) => void;
}

const NameListRow: React.FC<NameListRowProps> = React.memo(
  ({
    sn,
    prospect: p,
    isHi,
    onUpdateProspectDetails,
    onUpsertSlotProspect,
    onUpdateConnectup,
    onPromotePositive,
    onDeleteProspect,
    onOpenNoteDialog,
  }) => {
    const hasContent = Boolean(p && (p.name.trim() || p.note.trim()));
    const isDone = p?.zone === 'Done';

    return (
      <tr className="transition-colors hover:bg-yellow-50">
        <td className="px-0.5 py-1.5 text-center font-mono text-[10px] font-bold text-stone-500 tabular-nums sm:px-3 sm:py-2 sm:text-xs">
          {sn}
        </td>
        <td className="px-1 py-1.5 sm:px-3 sm:py-2">
          <input
            type="text"
            value={p?.name || ''}
            onChange={(e) => {
              const val = e.target.value;
              if (p) {
                onUpdateProspectDetails(p.id, { name: val });
              } else {
                onUpsertSlotProspect(sn, { name: val });
              }
            }}
            placeholder={isHi ? `नाम ${sn}` : `Name ${sn}`}
            aria-label={`Partner Name ${sn}`}
            className="min-h-[32px] w-full rounded border border-amber-200 bg-yellow-50/40 px-1.5 py-1 text-[11px] text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:bg-white focus:outline-none sm:min-h-[36px] sm:rounded-md sm:px-2.5 sm:text-sm"
          />
        </td>
        <td className="w-[100px] px-0 py-1.5 text-center sm:w-[100px] sm:px-0 sm:py-2">
          <button
            type="button"
            onClick={() => {
              if (p) {
                onUpdateConnectup(p.id, 'Done');
              } else {
                onUpsertSlotProspect(sn, {
                  zone: 'Done',
                  connectupAt: formatLocalDateTime(),
                });
              }
            }}
            aria-label={`Mark Complete Plan Done ${sn}`}
            className={`inline-flex min-h-[28px] w-[100px] items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition-colors sm:min-h-[32px] sm:rounded-md sm:px-2.5 sm:text-xs ${
              isDone
                ? 'border-emerald-400 bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                : 'border-amber-300 bg-white text-stone-800 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800'
            }`}
          >
            <Check className="h-3 w-3 shrink-0" />
            <span>Done</span>
          </button>
          {isDone && (
            <div className="mt-0.5 font-mono text-[9px] leading-tight text-stone-600 tabular-nums sm:text-[11px] sm:whitespace-nowrap">
              {p?.connectupAt || p?.updatedAt}
            </div>
          )}
        </td>
        <td className="px-1 py-1.5 sm:px-3 sm:py-2">
          <input
            type="text"
            value={p?.note || ''}
            onChange={(e) => {
              const val = e.target.value;
              if (p) {
                onUpdateProspectDetails(p.id, { note: val });
              } else {
                onUpsertSlotProspect(sn, { note: val });
              }
            }}
            placeholder={isHi ? 'रिमार्क...' : 'Remark...'}
            aria-label={`Remark ${sn}`}
            className="min-h-[32px] w-full rounded border border-amber-200 bg-yellow-50/40 px-1.5 py-1 text-[11px] text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:bg-white focus:outline-none sm:min-h-[36px] sm:rounded-md sm:px-2.5 sm:text-sm"
          />
        </td>
        <td className="px-0.5 py-1.5 text-center sm:px-2 sm:py-2">
          <label
            title="(NC) Plan Complete"
            className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-amber-800 sm:gap-1 sm:text-xs"
          >
            <input
              type="checkbox"
              checked={Boolean(p?.note)}
              onChange={() => {
                if (p) {
                  onOpenNoteDialog(p);
                } else {
                  onUpsertSlotProspect(sn, { note: 'Normal Info' });
                }
              }}
              aria-label={`(NC) Plan Complete ${sn}`}
              className="h-3.5 w-3.5 cursor-pointer accent-amber-600 sm:h-4 sm:w-4"
            />
            <span className="hidden sm:inline">NC</span>
          </label>
        </td>
        <td className="px-0.5 py-1.5 text-center sm:px-2 sm:py-2">
          <label
            title="(PC) Positive Info -> Info"
            className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-emerald-700 sm:gap-1 sm:text-xs"
          >
            <input
              type="checkbox"
              checked={false}
              disabled={!hasContent}
              onChange={(e) => {
                if (e.target.checked && p) {
                  onPromotePositive(p.id);
                }
              }}
              aria-label={`(PC) Plan Complete ${sn}`}
              className="h-3.5 w-3.5 cursor-pointer accent-emerald-600 disabled:cursor-not-allowed disabled:opacity-40 sm:h-4 sm:w-4"
            />
            <span className="hidden sm:inline">PC</span>
          </label>
        </td>
        <td className="px-0.5 py-1.5 text-center sm:px-2 sm:py-2">
          {p ? (
            <button
              type="button"
              onClick={() => onDeleteProspect(p.id)}
              aria-label={`Clear row ${sn}`}
              className="inline-flex h-6 w-5 items-center justify-center rounded text-stone-500 transition-colors hover:text-rose-700 sm:h-8 sm:w-8 sm:border sm:border-amber-200 sm:bg-yellow-50 sm:text-stone-600 sm:hover:border-rose-400"
            >
              <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </button>
          ) : (
            <span className="font-mono text-[10px] text-stone-400 sm:text-xs">
              —
            </span>
          )}
        </td>
      </tr>
    );
  }
);

NameListRow.displayName = 'NameListRow';

interface NameList100TableProps {
  lang: Lang;
  selectedMember: string;
  leaderProspects: Prospect[];
  canSyncSheets: boolean;
  hasSpreadsheet: boolean;
  isSyncing: boolean;
  onSetStageFilter: (stage: FunnelStage | 'ALL') => void;
  onBulkAddProspects: (
    items: Array<{
      name: string;
      phone: string;
      zone: Zone;
      stage: FunnelStage;
      note?: string;
      connectupAt?: string;
    }>
  ) => void;
  onUpdateProspectDetails: (
    prospectId: string,
    updates: { name?: string; phone?: string; note?: string }
  ) => void;
  onUpsertSlotProspect: (
    slotNumber: number,
    updates: {
      name?: string;
      phone?: string;
      zone?: Zone;
      note?: string;
      connectupAt?: string;
    }
  ) => void;
  onUpdateConnectup: (prospectId: string, zone: Zone) => void;
  onPromotePositive: (prospectId: string) => void;
  onDeleteProspect: (prospectId: string) => void;
  onOpenNoteDialog: (prospect: Prospect) => void;
  onOpenPartnerImport: () => void;
  onUploadToGoogleSheet: () => void;
}

export const NameList100Table: React.FC<NameList100TableProps> = React.memo(
  ({
    lang,
    selectedMember,
    leaderProspects,
    canSyncSheets,
    hasSpreadsheet,
    isSyncing,
    onSetStageFilter,
    onBulkAddProspects,
    onUpdateProspectDetails,
    onUpsertSlotProspect,
    onUpdateConnectup,
    onPromotePositive,
    onDeleteProspect,
    onOpenNoteDialog,
    onOpenPartnerImport,
    onUploadToGoogleSheet,
  }) => {
    const isHi = lang === 'hi';
    const [showBulkBox, setShowBulkBox] = useState(false);
    const [bulkText, setBulkText] = useState('');

    const listSlots = useMemo(() => {
      const nameListProspects = leaderProspects.filter(
        (p) => p.stage === 'Name List'
      );
      const slotRowsMap = new Map<number, Prospect>();
      const unslottedProspects: Prospect[] = [];

      for (const p of nameListProspects) {
        if (p.slotNumber && p.slotNumber >= 1 && !slotRowsMap.has(p.slotNumber)) {
          slotRowsMap.set(p.slotNumber, p);
        } else {
          unslottedProspects.push(p);
        }
      }

      let nextOpenSlot = 1;
      for (const p of unslottedProspects) {
        while (slotRowsMap.has(nextOpenSlot)) {
          nextOpenSlot += 1;
        }
        slotRowsMap.set(nextOpenSlot, p);
        nextOpenSlot += 1;
      }

      const maxSlotKey =
        slotRowsMap.size > 0 ? Math.max(...Array.from(slotRowsMap.keys())) : 100;
      const totalSlotsCount = Math.max(100, maxSlotKey);

      return Array.from({ length: totalSlotsCount }, (_, idx) => {
        const sn = idx + 1;
        return { sn, prospect: slotRowsMap.get(sn) || null };
      });
    }, [leaderProspects]);

    const handleBulkPasteSubmit = () => {
      const lines = bulkText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 100);
      if (lines.length === 0) return;

      const nowStr = formatLocalDateTime();
      const items = lines.map((line) => {
        const parts = line.split(/[,\t|]+/).map((s) => s.trim());
        return {
          name: parts[0] || line,
          phone: parts[1] || '—',
          zone: 'Pending' as Zone,
          stage: 'Name List' as FunnelStage,
          note: parts[2] || '',
          connectupAt: nowStr,
        };
      });
      onBulkAddProspects(items);
      onSetStageFilter('Name List');
      setBulkText('');
      setShowBulkBox(false);
    };

    return (
      <form
        onSubmit={(e) => e.preventDefault()}
        className="rounded-xl border border-amber-200 bg-[#fffdf2] p-2.5 shadow-sm sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-bold text-stone-950">
              Partner Name Add (100 Name List)
            </h3>
            <span className="font-mono text-xs font-semibold text-amber-800 tabular-nums">
              · {selectedMember} ({leaderProspects.length} / 100)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBulkBox((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-yellow-100 px-3 py-1.5 text-xs font-semibold text-stone-800 transition-colors hover:bg-amber-200 whitespace-nowrap shrink-0"
            >
              <span>
                {isHi ? '100 नाम एक साथ पेस्ट करें' : 'Bulk Paste 100 Names'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenPartnerImport}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>
                {isHi
                  ? 'Name List अपलोड (Sheet / CSV)'
                  : 'Upload Name List (Sheet / CSV)'}
              </span>
            </button>

            <button
              type="button"
              disabled={isSyncing}
              onClick={onUploadToGoogleSheet}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              <span>
                {!canSyncSheets
                  ? isHi
                    ? 'Google Sheet पर अपलोड करें'
                    : 'Upload Name List to Sheet'
                  : hasSpreadsheet
                    ? isHi
                      ? 'Name List Sheet में अपलोड करें'
                      : 'Upload Name List to Sheet'
                    : isHi
                      ? 'नई Google Sheet में अपलोड करें'
                      : 'Upload to New Google Sheet'}
              </span>
            </button>
          </div>
        </div>

        {showBulkBox && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-yellow-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-stone-700">
                {isHi
                  ? `${selectedMember} की Name List में जोड़ने के लिए 100 तक नाम पेस्ट करें (हर लाइन में 1 नाम):`
                  : `Paste up to 100 names for ${selectedMember}'s Name List (1 per line):`}
              </label>
              <span className="font-mono text-xs text-stone-600 tabular-nums">
                {
                  bulkText
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter(Boolean).length
                }{' '}
                / 100
              </span>
            </div>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={
                isHi
                  ? 'उदाहरण:\nRamesh Kumar\nSuresh Sharma'
                  : 'Example:\nRamesh Kumar\nSuresh Sharma'
              }
              className="mt-2 w-full rounded-md border border-amber-300 bg-white p-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none"
            />
            <div className="mt-2.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkBox(false)}
                className="min-h-[36px] rounded-md border border-amber-300 bg-yellow-100 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-amber-200"
              >
                {isHi ? 'बंद करें' : 'Close'}
              </button>
              <button
                type="button"
                onClick={handleBulkPasteSubmit}
                className="min-h-[36px] rounded-md bg-sky-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-sky-500"
              >
                {isHi ? 'Name List में जोड़ें' : 'Add All to Name List'}
              </button>
            </div>
          </div>
        )}

        <div className="mt-3 max-h-[520px] overflow-y-auto overflow-x-hidden rounded-lg border border-amber-200 bg-white sm:mt-4 sm:overflow-x-auto">
          <table className="w-full table-fixed border-collapse text-[11px] sm:table-auto sm:text-sm">
            <thead className="sticky top-0 z-10 bg-yellow-100">
              <tr className="border-b border-amber-200 text-[10px] font-semibold uppercase tracking-wide text-amber-900 sm:text-xs sm:tracking-wider">
                <th className="w-[8%] px-0.5 py-2 text-center sm:w-12 sm:px-3 sm:py-2.5">
                  SN
                </th>
                <th className="w-[27%] px-1 py-2 text-left sm:w-auto sm:px-3 sm:py-2.5">
                  NAME
                </th>
                <th className="w-[100px] px-1 py-2 text-center sm:w-[100px] sm:px-1 sm:py-2.5">
                  CONNECTUP
                </th>
                <th className="w-[21%] px-1 py-2 text-left sm:w-auto sm:px-3 sm:py-2.5">
                  REMARK
                </th>
                <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-2.5">
                  <div>NORMAL</div>
                  <div className="text-[10px] font-medium normal-case tracking-normal text-amber-800">
                    Connect Up
                  </div>
                </th>
                <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-2.5">
                  <div>P. (INFO)</div>
                  <div className="hidden text-[10px] font-medium normal-case tracking-normal text-emerald-700 sm:block">
                    Positive Info
                  </div>
                </th>
                <th className="w-[5%] px-0.5 py-2 text-center sm:w-14 sm:px-2 sm:py-2.5">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-200/80 bg-white">
              {listSlots.map(({ sn, prospect }) => (
                <NameListRow
                  key={prospect ? prospect.id : `slot-${sn}`}
                  sn={sn}
                  prospect={prospect}
                  isHi={isHi}
                  onUpdateProspectDetails={onUpdateProspectDetails}
                  onUpsertSlotProspect={onUpsertSlotProspect}
                  onUpdateConnectup={onUpdateConnectup}
                  onPromotePositive={onPromotePositive}
                  onDeleteProspect={onDeleteProspect}
                  onOpenNoteDialog={onOpenNoteDialog}
                />
              ))}
            </tbody>
          </table>
        </div>
      </form>
    );
  }
);

NameList100Table.displayName = 'NameList100Table';
