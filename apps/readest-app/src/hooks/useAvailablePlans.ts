export interface AvailablePlan {
  id: string;
  name: string;
  price: number;
}

export function useAvailablePlans() {
  return {
    plans: [] as AvailablePlan[],
    loading: false,
    error: null as string | null,
  };
}
