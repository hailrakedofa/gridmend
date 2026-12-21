# Gridmend

An offline CSV cleaner for support, operations and anyone who regularly inherits messy exports. Remove duplicate rows, trim stray whitespace and catch uneven columns in your browser before importing the result into a spreadsheet. Your file stays on your device.

![Gridmend's sample support export. Its row trail shows 3 removals, 3 rewrites and one width mismatch; the table preserves original line numbers.](assets/preview.jpg)

## Quick start

1. Open [Gridmend.html](Gridmend.html) on GitHub and choose **Download raw file** (the download icon). Then open the saved HTML in a modern browser. No installation or network connection is needed after download.
2. The bundled support-ticket sample starts with **15 data rows**. It removes two exact duplicates and one empty row, rewrites three rows, and leaves **12 rows**. In the preview, source line **8** is flagged because it has four fields where five are expected. Set **Short rows → Pad blanks** if you want to preserve the row and explicitly fill its last field.
3. Choose **Open a CSV**, **Paste data**, or drop your own file on the page. Toggle rules and switch between **Source** and **Clean copy**. **Save clean copy** downloads a new file; your source remains unchanged. **Save audit** downloads JSON with line numbers and finding types, not original cell values or the source filename.

## Same ID, different details?

Removing *identical* rows cannot tell you when two different rows claim the same order, item or asset. In **Find conflicting records**, choose an ID column under **Match on**. Set **Plus** to a second key (e.g. SKU inside each order) when a single ID is allowed to repeat. This check is read-only: it does **not** merge rows or choose a winner, and it never changes the normal clean CSV or its line-only JSON audit.

**Try order example** opens a small synthetic export. Match on **Order** alone: three groups contain seven surviving rows, including ordinary orders with different items. Match on **Order + SKU** instead: two groups contain four records to review. Order `0042`, SKU `MUG` has different depots (Bristol on source line 2; York on line 3). Order `0045`, SKU `TEA` has different statuses (lines 9 and 10). The row without an order ID is not grouped with anything.

![Gridmend comparing the two source lines for order 0042 and SKU MUG. Only the Depot field differs.](assets/key-conflicts.webp)

- Keys use exact, case-sensitive **strings** from the current clean copy, including the effect of enabled cleanup rules. `0042` is not `42`. There is no numeric coercion or fuzzy matching. Columns are selected by position even if their headers repeat.
- Headers, removed rows and wholly empty rows do not participate. On the remaining rows, missing or whitespace-only source key parts are counted as skipped instead of matching one another. Surviving identical copies alone are *not* a conflict: at least one non-key field (or its presence) must differ.
- Navigate groups to see only their differing columns, together with physical source line numbers. Use **Show full value** for long notes and row paging for large groups. An absent trailing field differs from an explicit empty cell unless the **Short rows** rule pads it.
- **Save conflict rows** exports every surviving row in every conflicting group, adjacent by group and in source order within it. Unlike **Save audit**, this CSV/TSV contains actual cell values. It uses the input delimiter, includes two leading group/line columns, and prefixes formula-like values in this review file even if that option is off for the clean file. Review contents before sharing; import untrusted spreadsheet data as text.
- Opening another file or changing separators clears the selected keys. Changing cleanup rules refreshes the current check. For 127–128-column inputs, the review file's two extra metadata columns can exceed Gridmend’s own 128-column re-import limit; the columns are still exported.

## What it handles

- UTF-8 comma, tab and semicolon text with quoted delimiters, literal quotes and multiline cells. Check the separator hint when automatic detection is uncertain.
- Case-sensitive whole-row duplicates, with the first occurrence retained. If trimming is on, it happens before duplicate matching. The first nonempty record can be kept as a header, independent of duplicate matching.
- Empty rows, whitespace and formula-looking values. The optional apostrophe prefix reduces common interpretation risks but is not a universal spreadsheet guarantee. Import untrusted files as text and don't enable external links.
- Short rows can stay as-is or receive empty trailing fields. Long rows are flagged and preserved rather than truncated. The first nonempty record defines expected width.
- Exports keep the selected delimiter and write UTF-8 with a BOM and CRLF record separators. Tab exports use .tsv. The application never infers data types or rewrites IDs like 0007 to numbers; spreadsheet import settings can still change them.

The file limit is 5 MiB, 50,000 records, 128 columns and 1 million cells. The preview shows the first 16 columns without dropping other columns from export. Gridmend is not an XLSX editor, a fuzzy deduplicator, or a schema validator. Nothing is saved between page reloads.

## Rebuild and test

    npm ci
    npm run build
    npm test
    npx playwright install chromium
    npm run test:browser

The checked-in HTML is generated from the sources in src/ without bundler dependencies. Browser checks open the local file in an offline Chromium context, exercise uploads, paste, drag-and-drop, malformed input, downloads and keyboard/touch flows, and scan responsive states with axe. Windows Excel, Firefox, Safari and a physical phone were not tested.

> Gridmend makes the cleanup inspectable: load a CSV, see which rows will change, and download a clean copy with a separate audit. It works entirely offline.

