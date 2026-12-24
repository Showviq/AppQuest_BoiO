"use client";

import { createContext, useContext } from "react";
import type { Colours } from "@/lib/publisher-page";

/** Colours being tried in Manage → Page, shown on the page behind at once. undefined: what is saved. null: Boi-O's own. */
export const LookPreview = createContext<(c: Colours | null | undefined) => void>(() => {});
export const useLookPreview = () => useContext(LookPreview);
