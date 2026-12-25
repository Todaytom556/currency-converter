# Currency Converter
Phone web app: pick currencies, type an amount, see all conversions.

- Live rates: Coinbase exchange rates, refreshed on open and every minute.
- Backup and gap filling: [Exchange Rate API](https://www.exchangerate-api.com), updated daily.
- Web: `python3 -m http.server`, then open http://localhost:8000
- Android: `cd android && gradle assembleRelease` (needs Android SDK 35)
- Tests: `node --test tests/`
