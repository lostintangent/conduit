export type UpdateStatus =
  | "idle"
  | "checking"
  | "downloading"
  | "downloaded"
  | "installing"
  | "disabled";

export type UpdateState = {
  status: UpdateStatus;
  releaseName?: string;
};

declare module "@shared/rpc" {
  interface Events {
    updates: { statusChanged: UpdateState };
  }
}
