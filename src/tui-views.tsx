import React from "react";
import {Box, Text} from "ink";

import {formatTimestamp, type AppLocale} from "./i18n.js";
import type {FeedEntry, FeedKind, ListItem, Palette, SectionId} from "./tui-model.js";

export function feedTone(kind: FeedKind, palette: Palette): string {
  switch (kind) {
    case "system": return palette.muted;
    case "guide": return palette.accent;
    case "error": return palette.danger;
    default: return palette.text;
  }
}

export function FeedList({entries, palette, locale, showTimestamps, emptyText}: {
  entries: FeedEntry[];
  palette: Palette;
  locale: AppLocale;
  showTimestamps: boolean;
  emptyText: string;
}) {
  if (entries.length === 0) {
    return <Text color={palette.muted}>{emptyText}</Text>;
  }
  return (
    <>
      {entries.map((entry) => (
        <Box key={entry.id} flexDirection="column">
          <Text color={feedTone(entry.kind, palette)} wrap="truncate-end">{`${showTimestamps ? `${formatTimestamp(locale, entry.timestamp)} ` : ""}${entry.title}`}</Text>
          {entry.lines[0] ? <Text color={palette.muted} wrap="truncate-end">{entry.lines[0]}</Text> : null}
        </Box>
      ))}
    </>
  );
}

export function RailView({entries, start, sectionIndex, palette, label}: {
  entries: SectionId[];
  start: number;
  sectionIndex: number;
  palette: Palette;
  label: (entry: SectionId) => string;
}) {
  return (
    <>
      {entries.map((entry, offset) => {
        const actualIndex = start + offset;
        const active = actualIndex === sectionIndex;
        return <Text key={entry} color={active ? palette.accent : palette.text} wrap="truncate-end">{active ? ">" : " "} {label(entry)}</Text>;
      })}
    </>
  );
}

export function ItemList({items, start, activeIndex, palette}: {
  items: ListItem[];
  start: number;
  activeIndex: number;
  palette: Palette;
}) {
  return (
    <>
      {items.map((item, offset) => {
        const actualIndex = start + offset;
        const active = actualIndex === activeIndex;
        return <Text key={item.id} color={active ? palette.accent : palette.text} wrap="truncate-end">{active ? ">" : " "} {item.label}{item.meta ? `  |  ${item.meta}` : ""}</Text>;
      })}
    </>
  );
}
