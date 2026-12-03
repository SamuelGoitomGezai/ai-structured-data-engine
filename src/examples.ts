export const examples = [
  {
    id: "fashion-sweden",
    text: "Jag vill starta ett klädföretag i Sverige med en budget på 50 000 kr.",
    output: JSON.stringify({
      industry: "Fashion", country: "Sweden", budget: 50_000, currency: "SEK"
    })
  },
  {
    id: "cafe-norway",
    text: "Jag vill öppna ett kafé i Norge med en budget på 120 000 NOK.",
    output: JSON.stringify({
      industry: "Cafe", country: "Norway", budget: 120_000, currency: "NOK"
    })
  },
  {
    id: "software-germany",
    text: "Jag vill starta ett mjukvaruföretag i Tyskland med 0 EUR i budget.",
    output: JSON.stringify({
      industry: "Software", country: "Germany", budget: 0, currency: "EUR"
    })
  }
] as const;
