# 🎹 Takt

Małe studio muzyczne w przeglądarce. Klikasz perkusję, bas i melodię na siatce szesnastu kroków, a gotowy bit zapisujesz do WAV albo wysyłasz komuś linkiem. Nie trzeba umieć grać.

### 👉 [Otwórz Takt](https://kubabgt.github.io/takt/)

![Siatka perkusji, basu i melodii podczas odtwarzania](img/zrzut.jpg)

## ✨ Co tu jest

- sześć instrumentów perkusyjnych z akcentami, bas i melodia w trzech barwach
- cztery wzorce, z których składasz utwór do 32 taktów
- pięć skal i dowolna tonacja, więc trudno zafałszować
- swing, echo, pogłos, filtr basu i głośność każdej ścieżki
- eksport do WAV, cały utwór w linku, autozapis i cofanie

Spacja puszcza i zatrzymuje utwór, a po siatce można chodzić strzałkami.

## 🤓 Jak to działa (w skrócie)

Wszystkie dźwięki robią się na żywo w Web Audio, nie ma ani jednej próbki. Nuty są planowane trochę do przodu według zegara dźwięku, a nie strony, dzięki czemu rytm się nie rozjeżdża.

Eksport do WAV używa tego samego syntezatora, tylko liczy szybciej, niż utwór trwa.

## 📁 Co jest w folderach

| Gdzie | Co tam jest |
| --- | --- |
| `js/synth.js` | instrumenty i efekty |
| `js/music.js` | skale, nuty w czasie, linki i zapis WAV |
| `js/app.js` | siatka, przyciski i odtwarzanie |
| `test/` | testy części muzycznej |
| `css/` | wygląd strony |
| `img/` | zrzuty do tego README |
| `index.html` | strona, od niej wszystko startuje |

## 🚀 Jak odpalić u siebie

Nic nie trzeba instalować ani budować, wystarczy zwykły serwer plików:

```
python -m http.server
```

i wchodzisz na http://localhost:8000. Testy (potrzebny Node): `npm test`.
