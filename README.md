# Gridmend

An offline CSV cleaner for support, operations and anyone who regularly inherits messy exports. Remove duplicate rows, trim stray whitespace and catch uneven columns in your browser before importing the result into a spreadsheet. Your file stays on your device.

![Gridmend's sample support export. Its row trail shows 3 removals, 3 rewrites and one width mismatch; the table preserves original line numbers.](assets/preview.jpg)

## Quick start

1. Open [Gridmend.html](Gridmend.html) on GitHub and choose **Download raw file** (the download icon). Then open the saved HTML in a modern browser. No installation or network connection is needed after download.
2. The bundled support-ticket sample starts with **15 data rows**. It removes two exact duplicates and one empty row, rewrites three rows, and leaves **12 rows**. In the preview, source line **8** is flagged because it has four fields where five are expected. Set **Short rows → Pad blanks** if you want to preserve the row and explicitly fill its last field.
3. Choose **Open a CSV**, **Paste data**, or drop your own file on the page. Toggle rules and switch between **Source** and **Clean copy**. **Save clean copy** downloads a new file; your source remains unchanged. **Save audit** downloads JSON with line numbers and finding types, not original cell values or the source filename.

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

The checked-in HTML is generated from the three files in src/ without bundler dependencies. Browser checks open the local file in an offline Chromium context, exercise uploads, paste, drag-and-drop, malformed input, downloads and keyboard/touch flows, and scan responsive states with axe. Windows Excel, Firefox, Safari and a physical phone were not tested.

> Gridmend makes the cleanup inspectable: load a CSV, see which rows will change, and download a clean copy with a separate audit. It works entirely offline.

