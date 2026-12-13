import { LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";

export function GuestTableSkeleton({ byEvent }: { byEvent: boolean }) {
  const widths = byEvent ? ["72%", "54%", "65%", "70%"] : ["80%", "62%", "64%", "72%", "78%", "70%"];
  return (
    <LoadingSkeleton label="Loading guests" className="guest-card guest-table-wrap">
      <table className="guest-table guest-table-skeleton">
        <thead><tr>
          {widths.map((width, column) => <td key={column}><SkeletonBlock width={width} height={10} /></td>)}
        </tr></thead>
        <tbody>
          {[0, 1, 2, 3, 4].map((row) => (
            <tr key={row}>
              {widths.map((width, column) => (
                <td key={column}>
                  <SkeletonBlock width={row % 2 ? "55%" : width} height={column === 0 ? 13 : 11} />
                  {column === 0 && <SkeletonBlock width="62%" height={9} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </LoadingSkeleton>
  );
}
