import { eventSuggestions, type WeddingEvent } from "../../../shared/contracts/event.js";

const photos: Record<WeddingEvent["eventType"], string> = {
  mehendi: "mehendi", haldi: "mehendi", sangeet: "sangeet", ceremony: "ceremony", reception: "reception",
  engagement: "ceremony", roka: "ceremony", welcome_dinner: "reception", cocktail: "sangeet",
  baraat: "ceremony", varmala: "ceremony", vidai: "ceremony", farewell_brunch: "reception", custom: "generic",
};

export function eventPhoto(event: Pick<WeddingEvent, "eventType" | "name">) {
  if (event.eventType && event.eventType !== "custom") return photos[event.eventType] ?? "generic";
  const name = event.name.toLowerCase().replace(/[^a-z]+/g, " ").trim();
  const match = eventSuggestions.find((idea) => ` ${name} `.includes(` ${idea.name.toLowerCase()} `));
  if (match) return photos[match.type];
  if (/\bmehndi\b/.test(name)) return photos.mehendi;
  if (/\bpheras?\b/.test(name)) return photos.ceremony;
  return "generic";
}
