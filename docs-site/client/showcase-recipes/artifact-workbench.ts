import { mountDeck } from './artifact-deck.ts';
import { mountDocument } from './artifact-document.ts';
import { mountRendering } from './artifact-rendering.ts';
import { mountProcess } from './artifact-process.ts';
import { mountWorkbook } from './artifact-workbook.ts';

const workbook = document.getElementById('workbench-workbook');
if (workbook) mountWorkbook(workbook);

const documentEditor = document.getElementById('workbench-document');
if (documentEditor) mountDocument(documentEditor);

const deck = document.getElementById('workbench-deck');
if (deck) mountDeck(deck);

const reader = document.getElementById('workbench-render');
if (reader) mountRendering(reader);

const process = document.getElementById('workbench-process');
if (process) mountProcess(process);
