const landingPhoto = {
  mehendi: new URL("../landing/preview-mehendi.jpg", import.meta.url).href,
  sangeet: new URL("../landing/preview-sangeet.jpg", import.meta.url).href,
  ceremony: new URL("../landing/preview-ceremony.jpg", import.meta.url).href,
  mandap: new URL("../landing/invitation-photo.jpg", import.meta.url).href,
  couple: new URL("../weddings/onboarding-wedding.jpg", import.meta.url).href,
  reception: new URL("./reception.jpg", import.meta.url).href,
};

export type GalleryEvent = { id: string; name: string };
export type GalleryPhoto = {
  id: string;
  src: string;
  eventId: string;
  uploader: string;
  uploadedAt: string;
};

export const sampleEvents: GalleryEvent[] = [
  { id: "mehendi", name: "Mehendi" },
  { id: "sangeet", name: "Sangeet" },
  { id: "ceremony", name: "Wedding Ceremony" },
  { id: "reception", name: "Reception" },
];

const photos = [
  ["reception", "reception", "Rohan Mehta", "2027-11-16T16:48:00Z"],
  ["ceremony", "ceremony", "Ananya Sharma", "2027-11-15T13:05:00Z"],
  ["mandap", "ceremony", "Arjun Shah", "2027-11-15T12:12:00Z"],
  ["sangeet", "sangeet", "Meera Nair", "2027-11-14T15:12:00Z"],
  ["couple", "sangeet", "Priya Nair", "2027-11-14T14:45:00Z"],
  ["mehendi", "mehendi", "Meera Nair", "2027-11-14T10:00:00Z"],
  ["mandap", "mehendi", "Kabir Verma", "2027-11-14T09:15:00Z"],
  ["reception", "reception", "Ananya Sharma", "2027-11-13T16:10:00Z"],
  ["ceremony", "ceremony", "Rohan Mehta", "2027-11-13T15:00:00Z"],
  ["sangeet", "sangeet", "Arjun Shah", "2027-11-13T14:30:00Z"],
  ["mehendi", "mehendi", "Priya Nair", "2027-11-13T10:20:00Z"],
  ["couple", "ceremony", "Meera Nair", "2027-11-13T08:30:00Z"],
] as const;

export const samplePhotos: GalleryPhoto[] = photos.map(([src, eventId, uploader, uploadedAt], index) => ({
  id: `sample-${index}`, src: landingPhoto[src], eventId, uploader, uploadedAt,
}));
