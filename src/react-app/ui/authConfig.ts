import { useEffect, useState } from "react";
import { api } from "../api";

// どのログインが使えるか（鍵が置かれているか）。一度読んだら持っておく
let configCache: { google: boolean; apple: boolean } | null = null;

export const useAuthConfig = () => {
	const [config, setConfig] = useState(configCache);
	useEffect(() => {
		if (configCache) return;
		api
			.authConfig()
			.then((r) => {
				configCache = r;
				setConfig(r);
			})
			.catch(() => setConfig({ google: false, apple: false }));
	}, []);
	return config;
};
