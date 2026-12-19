interface Props {
  symbols: string[];
  selected: string | null;
  onSelect: (symbol: string) => void;
}

export function SymbolTabs({ symbols, selected, onSelect }: Props) {
  return (
    <nav className="tabs" role="tablist">
      {symbols.map((s) => (
        <button
          key={s}
          type="button"
          role="tab"
          aria-selected={s === selected}
          className={s === selected ? 'tab active' : 'tab'}
          data-testid="symbol-tab"
          data-symbol={s}
          onClick={() => onSelect(s)}
        >
          {s}
        </button>
      ))}
    </nav>
  );
}
