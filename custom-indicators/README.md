# Custom Indicators Folder (`custom-indicators/`)

Place `.json` indicator definitions here and the terminal loads them automatically under **Indicators -> Custom Folder**.

## Supported Variables & Functions (Safe Math Engine)
- Variables: `open`, `high`, `low`, `close`, `volume`, `hl2`, `hlc3`, `ohlc4`
- Functions: `sma(series, period)`, `ema(series, period)`, `rma(series, period)`, `rsi(period)`, `atr(period)`
- Operators: `+`, `-`, `*`, `/`, parentheses `(...)`

## Example JSON Format
```json
{
  "id": "ema_momentum_spread",
  "name": "EMA Momentum Spread %",
  "pane": "sub",
  "color": "#38bdf8",
  "formula": "(ema(close, 9) - ema(close, 21)) / close * 100",
  "description": "Normalized spread between fast and slow EMAs"
}
```
