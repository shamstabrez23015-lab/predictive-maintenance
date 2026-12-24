import {
  API_BASE_URL,
  ApiError,
  api,
  setStoredAuthToken,
  unwrapList,
} from "./api";

describe("api service", () => {
  afterEach(() => {
    setStoredAuthToken("");
    vi.restoreAllMocks();
  });

  it("attaches Authorization header when a DRF token is stored", async () => {
    setStoredAuthToken("abc123token");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => [],
    });

    await api.getMachines();
    expect(fetchSpy).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/machines/`,
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Token abc123token",
        }),
      })
    );
  });

  it("unwrapList supports plain arrays and paginated DRF responses", () => {
    expect(unwrapList([{ id: 1 }])).toEqual([{ id: 1 }]);
    expect(unwrapList({ count: 1, results: [{ id: 2 }] })).toEqual([{ id: 2 }]);
    expect(unwrapList(null)).toEqual([]);
  });

  it("builds query parameters and parses JSON responses", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => [{ id: 1, name: "Press 1" }],
    });

    const data = await api.getAlerts({
      machine: 1,
      severity: "Critical",
      status: undefined,
    });

    expect(data).toEqual([{ id: 1, name: "Press 1" }]);
    expect(fetchSpy).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/alerts/?machine=1&severity=Critical`,
      expect.objectContaining({ headers: {} })
    );
  });

  it("throws ApiError with extracted backend validation message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 400,
      headers: { get: () => "application/json" },
      json: async () => ({ name: ["Machine name cannot be blank."] }),
    });

    await expect(api.createMachine({ name: "" })).rejects.toThrow(
      "name: Machine name cannot be blank."
    );
  });

  it("returns null on 204 No Content responses", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 204,
      headers: { get: () => "" },
    });

    await expect(api.deleteMachine(3)).resolves.toBeNull();
  });

  it("wraps network failures in ApiError with status 0", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("Failed to fetch")
    );

    try {
      await api.getMachines();
      throw new Error("Expected api.getMachines to reject");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(0);
    }
  });
});
