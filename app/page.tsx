import { getUser } from "./auth";
import Workspace from "./workspace";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getUser();
  return <Workspace name={user?.displayName ?? null} />;
}
