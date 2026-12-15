import { useEffect, useState } from "react";
import { authClient } from "../../auth";

// どの方法でログインしているか（Apple・Google）
const PROVIDER_LABEL: Record<string, string> = { apple: "Apple", google: "Google" };
export const useProvider = (userId: string | undefined) => {
	const [provider, setProvider] = useState<string | null>(null);
	useEffect(() => {
		if (!userId) return;
		authClient
			.listAccounts()
			.then((r) => {
				const id = r.data?.find((a) => PROVIDER_LABEL[a.providerId])?.providerId;
				setProvider(id ? PROVIDER_LABEL[id] : null);
			})
			.catch(() => undefined);
	}, [userId]);
	return userId ? provider : null;
};
