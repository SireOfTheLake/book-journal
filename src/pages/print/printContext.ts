import { createContext, useContext } from 'react';

/** True inside the printed journal, where some pages leave things out or lay them out differently. */
export const PrintContext = createContext(false);
export const usePrinting = () => useContext(PrintContext);

/** The period being printed (a whole year, or one month of it), so a page can point out what happened in it. */
export const PeriodContext = createContext<{ year: number; month: number | null } | null>(null);
export const usePrintPeriod = () => useContext(PeriodContext);

/** Whether a date (YYYY-MM-DD) falls in the printed month. A whole-year printout points nothing out. */
export const inPrintedMonth = (period: { year: number; month: number | null } | null, date: string | null) =>
  !!period && period.month !== null && !!date && date.slice(0, 7) === `${period.year}-${String(period.month).padStart(2, '0')}`;
