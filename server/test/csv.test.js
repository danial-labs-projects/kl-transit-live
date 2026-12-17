import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseCsvObjects } from '../src/csv.js';

test('parses plain rows with CRLF endings and a byte order mark', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
});

test('keeps commas and escaped quotes inside quoted fields', () => {
  assert.deepEqual(parseCsv('name,desc\nT1,"Pasar Seni, ""Hab"" Utama"\n'), [
    ['name', 'desc'],
    ['T1', 'Pasar Seni, "Hab" Utama'],
  ]);
});

test('handles a last line without a newline and skips blank lines', () => {
  assert.deepEqual(parseCsv('a,b\n\n1,2'), [['a', 'b'], ['1', '2']]);
});

test('keeps empty fields', () => {
  assert.deepEqual(parseCsv('a,b,c\n1,,3\n'), [['a', 'b', 'c'], ['1', '', '3']]);
});

test('maps rows to objects by header and trims values', () => {
  assert.deepEqual(parseCsvObjects('route_id, route_short_name\nU3000, 300\n'), [
    { route_id: 'U3000', route_short_name: '300' },
  ]);
});
