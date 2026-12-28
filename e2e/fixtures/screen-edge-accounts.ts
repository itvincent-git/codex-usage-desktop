import type { EdgeAccounts } from "../../src/lib/screen-edge-accounts";

export const edgeAccounts: EdgeAccounts = {
  account: "Account", count: "4 accounts", columns: ["5h left", "Week left"],
  rows: ["vincent", "work", "personal", "backup"].map((name, index) => ({
    name, tooltip: name + "@example.com", detail: index ? "Plus" : "Pro · Current",
    current: !index, message: "", monthly: false,
    meters: [
      { value: [82, 12, 96, 0][index]!, reset: "14:30", countdown: "2h30m" },
      { value: [45, 68, 91, 23][index]!, reset: "12/31 17:00", countdown: "3d5h" },
    ],
  })),
};
