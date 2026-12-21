// UI only. The server separately mounts only allowed procedures.
export const setupOnly = import.meta.env.MODE === "setup";
export const dashboardOnly = setupOnly || import.meta.env.MODE === "dashboard";
