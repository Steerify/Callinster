import { useRouter } from "expo-router";
import { useEffect } from "react";
import Loader from "../components/Loader";

/**
 * Paystack's checkout sends the browser back to callinster://paystack. The
 * purchase flow in SubscriptionContext confirms the payment itself, so this
 * route only steps out of the way and returns to where the user was.
 */
export default function PaystackReturn() {
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => {
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    }, 0);
    return () => clearTimeout(timer);
  }, [router]);

  return <Loader style={{ flex: 1 }} />;
}
