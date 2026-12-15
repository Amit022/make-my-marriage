const navigation = [
  ["#workspace", "Workspace"],
  ["#how-it-works", "How it works"],
  ["#for-guests", "For guests"],
  ["#faq", "FAQ"],
] as const;

export function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
  return navigation.map(([href, label]) => (
    <a href={href} key={href} onClick={onNavigate}>{label}</a>
  ));
}
