import { ScreenSkeleton } from "../../components/screen-skeleton";
import { ScreenMain } from "../../components/screen-title";

export default function AppLoading() {
  return (
    <ScreenMain className="flex flex-col">
      <ScreenSkeleton />
    </ScreenMain>
  );
}
