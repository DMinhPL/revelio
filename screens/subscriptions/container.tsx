import { getCategoryOptions, getSubscriptions, getWalletOptions } from '@/core/queries/catalog';
import { parts, todayVN } from '@/core/domain/dates';
import { SubscriptionsView } from './view';

export async function SubscriptionsContainer() {
  const today = todayVN();
  const { year, month } = parts(today);
  const [subs, wallets, categories] = await Promise.all([
    getSubscriptions(year, month),
    getWalletOptions(),
    getCategoryOptions(),
  ]);
  return <SubscriptionsView today={today} subs={subs} wallets={wallets} categories={categories} />;
}
