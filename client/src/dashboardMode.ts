// UI only. The server separately mounts only allowed procedures.
export const setupOnly = import.meta.env.MODE === "setup";
export const ownerTrial = import.meta.env.MODE === "trial";
export const dashboardOnly = ownerTrial || setupOnly || import.meta.env.MODE === "dashboard";
