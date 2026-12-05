
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Gameweek = {
  id: number;
  fpl_gameweek_number: number;
  name: string;
  deadline: string | null;
  status: "upcoming" | "open" | "locked" | "completed";
};

type Tier = {
  name: string;
  feePence: number;
  price: string;
  description: string;
  accent: string;
  available: boolean;
};

type AvailableGroup = {
  group_id: number;
  gameweek_id: number;
  group_number: number;
  max_participants: number;
  group_status: string;
  entry_fee_pence: number;
  participant_count: number;
  user_has_joined: boolean;
};

type JoinResult = {
  success: boolean;
  entry_id: number;
  group_id: number;
  group_number: number;
  participant_count: number;
  max_participants: number;
  group_status: string;
  entry_fee_pence: number;
};

const TIERS: Tier[] = [
  {
    name: "Free Clash",
    feePence: 0,
    price: "FREE",
    description: "Join the gameweek battle at no cost.",
    accent: "border-green-400/50",
    available: true,
  },
  {
    name: "Regular Clash",
    feePence: 5000,
    price: "KSh 50",
    description: "Enter the regular gameweek battle.",
    accent: "border-green-400/40",
    available: false,
  },
  {
    name: "Standard Clash",
    feePence: 10000,
    price: "KSh 100",
    description: "Step up to the standard tier.",
    accent: "border-sky-400/40",
    available: false,
  },
  {
    name: "Premium Clash",
    feePence: 25000,
    price: "KSh 250",
    description: "Compete in the premium tier.",
    accent: "border-amber-400/40",
    available: false,
  },
];

export default function CompetitionsPage() {
  const router = useRouter();

  const [gameweeks, setGameweeks] = useState<Gameweek[]>([]);
  const [groups, setGroups] = useState<AvailableGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState<JoinResult | null>(null);

  async function loadCompetitions() {
    setLoading(true);
    setMessage("");

    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !authData.user) {
      router.replace("/auth");
      return;
    }

    const { data: team, error: teamError } = await supabase
      .from("fpl_teams")
      .select("verified")
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (teamError) {
      setMessage("Could not check your FPL team. Please refresh.");
      setLoading(false);
      return;
    }

    if (!team?.verified) {
      setMessage(
        "Please link and verify your FPL team before joining competitions."
      );
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("gameweeks")
      .select("id, fpl_gameweek_number, name, deadline, status")
      .gte("fpl_gameweek_number", 1)
      .lte("fpl_gameweek_number", 38)
      .in("status", ["upcoming", "open"])
      .order("fpl_gameweek_number", { ascending: true });

    if (error) {
      console.error("Could not load gameweeks:", error.message);
      setMessage("Could not load competitions. Please refresh the page.");
      setLoading(false);
      return;
    }

    const allGameweeks = (data ?? []) as Gameweek[];
    const now = Date.now();

    // Find the active Gameweek with a valid future deadline.
    const activeGameweek = allGameweeks.find((gameweek) => {
      if (gameweek.status !== "open" || !gameweek.deadline) {
        return false;
      }

      const deadlineTime = new Date(gameweek.deadline).getTime();

      return (
        !Number.isNaN(deadlineTime) &&
        deadlineTime > now
      );
    });

    // Find upcoming Gameweeks with future or unannounced deadlines.
    const upcomingGameweeks = allGameweeks.filter((gameweek) => {
      if (gameweek.status !== "upcoming") {
        return false;
      }

      if (!gameweek.deadline) {
        return true;
      }

      const deadlineTime = new Date(gameweek.deadline).getTime();

      return (
        !Number.isNaN(deadlineTime) &&
        deadlineTime > now
      );
    });

    // Display ONLY one Gameweek.
    // Prefer the active Gameweek; otherwise show the next upcoming one.
    const visibleGameweeks: Gameweek[] = activeGameweek
      ? [activeGameweek]
      : upcomingGameweeks.slice(0, 1);

    setGameweeks(visibleGameweeks);

    const { data: groupData, error: groupError } =
      await supabase.rpc("get_group_availability");

    if (groupError) {
      console.error(
        "Could not load group availability:",
        groupError.message
      );

      setGroups([]);
      setMessage(
        "Gameweeks loaded, but group availability could not be loaded. Please refresh."
      );
    } else {
      // Only show groups belonging to the displayed Gameweek.
      const visibleGameweekIds = new Set(
        visibleGameweeks.map((gameweek) => gameweek.id)
      );

      setGroups(
        ((groupData ?? []) as AvailableGroup[]).filter((group) =>
          visibleGameweekIds.has(Number(group.gameweek_id))
        )
      );
    }

    setLoading(false);
  }

  useEffect(() => {
    void loadCompetitions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function joinCompetition(gameweekId: number, tier: Tier) {
    if (!tier.available || tier.feePence !== 0) {
      setMessage("This competition tier is coming soon.");
      return;
    }

    const requestId = `${gameweekId}-${tier.feePence}`;

    setJoiningId(requestId);
    setMessage("");
    setSuccess(null);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        router.push("/auth");
        return;
      }

      const selectedGameweek = gameweeks.find(
        (gameweek) => gameweek.id === gameweekId
      );

      const isValidGameweek =
        selectedGameweek &&
        selectedGameweek.status === "open" &&
        selectedGameweek.fpl_gameweek_number >= 1 &&
        selectedGameweek.fpl_gameweek_number <= 38 &&
        selectedGameweek.deadline !== null &&
        new Date(selectedGameweek.deadline).getTime() > Date.now();

      if (!isValidGameweek) {
        setMessage(
          "This gameweek is not currently available to join. Please refresh and try another gameweek."
        );

        await loadCompetitions();
        return;
      }

      const { data, error } = await supabase.rpc("join_gameweek", {
        p_gameweek_id: gameweekId,
        p_entry_fee_pence: 0,
      });

      if (error) {
        setMessage(error.message || "Could not join this competition.");
        return;
      }

      const result = data as JoinResult;

      if (!result?.success) {
        setMessage(
          "The competition could not be joined. Please try again."
        );
        return;
      }

      setSuccess(result);
      await loadCompetitions();
    } catch (error) {
      console.error("Join competition error:", error);
      setMessage("Something went wrong. Please try again.");
    } finally {
      setJoiningId(null);
    }
  }

  function formatDeadline(deadline: string | null) {
    if (!deadline) return "Not yet announced";

    const date = new Date(deadline);

    if (Number.isNaN(date.getTime())) return "Not available";

    return date.toLocaleString("en-KE", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Nairobi",
    });
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center justify-between gap-4">
          <a
            href="/"
            className="text-xl font-black tracking-widest text-green-400"
          >
            FPL CLASH
          </a>

          <button
            onClick={() => router.push("/dashboard")}
            className="rounded-lg border border-white/20 px-4 py-2 text-sm hover:bg-white/10"
          >
            Dashboard
          </button>
        </header>

        <section className="mt-14">
          <p className="text-sm font-semibold uppercase tracking-widest text-green-400">
            Gameweek competitions
          </p>

          <h1 className="mt-3 text-4xl font-black">
            Choose your battle.
          </h1>

          <p className="mt-3 max-w-2xl leading-7 text-slate-400">
            Join a one-gameweek competition and compete against up to nine
            other managers for the highest official FPL score. Start with
            Free Clash. More tiers are coming soon.
          </p>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Available tiers</p>
            <p className="mt-2 text-2xl font-black">1 Free</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Managers per group</p>
            <p className="mt-2 text-2xl font-black">10</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Competition duration</p>
            <p className="mt-2 text-2xl font-black">1 Gameweek</p>
          </div>
        </section>

        {success && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            role="presentation"
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="entry-confirmed-title"
              className="w-full max-w-lg rounded-2xl border border-green-400/30 bg-slate-900 p-6 shadow-2xl"
            >
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSuccess(null)}
                  aria-label="Close confirmation"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-xl text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  ×
                </button>
              </div>

              <h2
                id="entry-confirmed-title"
                className="text-xl font-bold text-green-300"
              >
                You're in! Entry confirmed.
              </h2>

              <p className="mt-3 text-slate-200">
                Free Clash · Group {success.group_number}
              </p>

              <p className="mt-2 text-sm text-slate-300">
                Participants: {success.participant_count} of{" "}
                {success.max_participants}
              </p>

              <p className="mt-2 text-sm text-slate-400">
                Entry #{success.entry_id} · Confirmed · No payment required
              </p>

              <button
                onClick={() => router.push("/my-entries")}
                className="mt-6 w-full rounded-lg bg-green-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-green-300"
              >
                View my entries
              </button>

              <button
                onClick={() => setSuccess(null)}
                className="mt-3 w-full rounded-lg border border-white/20 px-4 py-3 text-sm font-bold text-white hover:bg-white/10"
              >
                Back to competitions
              </button>
            </section>
          </div>
        )}

        {message && (
          <div
            role="alert"
            className="mt-8 rounded-xl border border-amber-400/30 bg-amber-400/5 p-5 text-amber-200"
          >
            {message}
          </div>
        )}

        <section className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">
              Active and next Gameweeks
            </h2>

            <button
              onClick={() => void loadCompetitions()}
              disabled={loading || joiningId !== null}
              className="rounded-lg border border-white/20 px-4 py-2 text-sm hover:bg-white/10 disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh gameweeks"}
            </button>
          </div>

          {loading ? (
            <p className="mt-5 text-slate-400">
              Loading available gameweeks...
            </p>
          ) : message && gameweeks.length === 0 ? (
            <p className="mt-5 text-slate-400">
              Check the message above for details.
            </p>
          ) : gameweeks.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-white/10 bg-slate-900 p-8">
              <h3 className="text-lg font-bold">
                No gameweeks available yet
              </h3>

              <p className="mt-2 leading-7 text-slate-400">
                There are currently no upcoming gameweeks available to
                join. Please check again later.
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-8">
              {gameweeks.map((gameweek, index) => {
                const deadlineTime = gameweek.deadline
                  ? new Date(gameweek.deadline).getTime()
                  : 0;

                const deadlinePassed =
                  !deadlineTime || deadlineTime <= Date.now();

                const canJoin =
                  gameweek.status === "open" &&
                  gameweek.fpl_gameweek_number >= 1 &&
                  gameweek.fpl_gameweek_number <= 38 &&
                  !deadlinePassed;

                const isActive = gameweek.status === "open";

                return (
                  <section
                    key={gameweek.id}
                    className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-green-400">
                            FPL GAMEWEEK {gameweek.fpl_gameweek_number}
                          </p>

                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              isActive
                                ? "bg-green-400/10 text-green-300"
                                : "bg-sky-400/10 text-sky-300"
                            }`}
                          >
                            {isActive
                              ? "Active Gameweek"
                              : index === 0
                                ? "Upcoming Gameweek"
                                : "Next Gameweek"}
                          </span>
                        </div>

                        <h3 className="mt-2 text-2xl font-black">
                          {gameweek.name}
                        </h3>

                        <p className="mt-2 text-sm text-slate-400">
                          Deadline: {formatDeadline(gameweek.deadline)} (EAT)
                        </p>
                      </div>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          canJoin
                            ? "bg-green-400/10 text-green-400"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {canJoin
                          ? "Open"
                          : deadlinePassed
                            ? "Deadline passed"
                            : "Not yet open"}
                      </span>
                    </div>

                    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      {TIERS.map((tier) => {
                        const requestId = `${gameweek.id}-${tier.feePence}`;
                        const isJoining = joiningId === requestId;

                        return (
                          <article
                            key={tier.feePence}
                            className={`flex flex-col rounded-xl border ${tier.accent} bg-slate-950 p-5 ${
                              !tier.available ? "opacity-80" : ""
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-semibold text-slate-300">
                                  {tier.name}
                                </p>

                                {tier.available ? (
                                  <span className="rounded-full bg-green-400/10 px-2 py-1 text-xs font-bold text-green-300">
                                    Available
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-slate-700 px-2 py-1 text-xs font-bold text-slate-300">
                                    Coming Soon
                                  </span>
                                )}
                              </div>

                              <p className="mt-2 text-3xl font-black">
                                {tier.price}
                              </p>

                              <p className="mt-2 min-h-10 text-sm leading-5 text-slate-400">
                                {tier.description}
                              </p>

                              <p className="mt-4 text-xs text-slate-500">
                                One gameweek · 10 managers per group
                              </p>

                              <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-3">
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                                  Existing groups
                                </p>

                                {(() => {
                                  const tierGroups = groups.filter(
                                    (group) =>
                                      Number(group.gameweek_id) ===
                                        gameweek.id &&
                                      Number(group.entry_fee_pence) ===
                                        tier.feePence
                                  );

                                  if (tierGroups.length === 0) {
                                    return (
                                      <p className="mt-2 text-sm text-slate-500">
                                        No groups yet. You'll be in the first
                                        group.
                                      </p>
                                    );
                                  }

                                  return (
                                    <div className="mt-2 space-y-2">
                                      {tierGroups.map((group) => {
                                        const count =
                                          Number(group.participant_count) || 0;

                                        const capacity =
                                          Number(group.max_participants) || 10;

                                        const spaces = Math.max(
                                          0,
                                          capacity - count
                                        );

                                        return (
                                          <div
                                            key={group.group_id}
                                            className="flex items-center justify-between gap-2 text-sm"
                                          >
                                            <span className="text-slate-300">
                                              Group {group.group_number}
                                              {group.user_has_joined
                                                ? " · You joined"
                                                : ""}
                                            </span>

                                            <span
                                              className={
                                                spaces > 0
                                                  ? "font-semibold text-green-300"
                                                  : "font-semibold text-slate-500"
                                              }
                                            >
                                              {count}/{capacity} · {spaces}{" "}
                                              spaces
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>

                            <button
                              onClick={() =>
                                void joinCompetition(gameweek.id, tier)
                              }
                              disabled={
                                !tier.available ||
                                !canJoin ||
                                joiningId !== null
                              }
                              className={`mt-5 w-full rounded-lg px-4 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                tier.available
                                  ? "bg-green-400 text-slate-950 hover:bg-green-300"
                                  : "border border-white/10 bg-slate-800 text-slate-400"
                              }`}
                            >
                              {isJoining
                                ? "Joining..."
                                : tier.available
                                  ? canJoin
                                    ? "Join Free Competition"
                                    : "Not currently available"
                                  : "Coming Soon"}
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </section>

        <p className="mt-10 text-center text-xs leading-6 text-slate-500">
          FPL Clash free competitions are currently available. Paid tiers
          and M-Pesa payments are coming soon. FPL Clash is an independent
          concept and is not affiliated with or endorsed by the Premier League.
        </p>
      </div>
    </main>
  );
}
