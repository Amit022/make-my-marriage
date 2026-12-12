const navigation = [
  ["#how-it-works", "How it works"],
  ["#features", "Features"],
  ["#for-guests", "For guests"],
] as const;

export function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
  return navigation.map(([href, label]) => (
    <a href={href} key={href} onClick={onNavigate}>{label}</a>
  ));
}
