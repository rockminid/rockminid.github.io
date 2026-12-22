import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

interface SortableThProps {
  active: boolean;
  asc: boolean;
  onSort: () => void;
  className?: string;
  children: React.ReactNode;
}

/** Column header that sorts: a real button for the keyboard, with the direction shown and announced. */
export const SortableTh: React.FC<SortableThProps> = ({ active, asc, onSort, className = '', children }) => {
  const Icon = !active ? ArrowUpDown : asc ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (asc ? 'ascending' : 'descending') : 'none'} className={`py-3 px-3 ${className}`}>
      <button
        type="button"
        onClick={onSort}
        className="inline-flex items-center gap-1 whitespace-nowrap uppercase tracking-wider font-semibold hover:text-stone-200"
      >
        {children}
        <Icon className={`w-3 h-3 shrink-0 ${active ? 'text-amber-400' : 'text-stone-500'}`} aria-hidden="true" />
      </button>
    </th>
  );
};
