import { AudioProvider } from "@/components/audio/audio-store";
import { AudioSpacer, MiniPlayer } from "@/components/audio/player";
import { HighlightsProvider } from "@/components/highlights/highlights-store";
import { AuthorPostsProvider } from "@/components/social/author-posts";
import { NotFinishedNotice } from "@/components/library/not-finished-notice";
import { LibraryProvider } from "@/components/library-store";
import { SocialProvider } from "@/components/social/social-store";
import { DemoPageLabel } from "@/components/demo-page-label";
import { SignInToSave } from "@/components/guest-gate";
import { BottomNav, OfflineBanner, RightRail, SideNav } from "@/components/nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <LibraryProvider>
      <SocialProvider>
      <AudioProvider>
      <HighlightsProvider>
      <AuthorPostsProvider>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <OfflineBanner />
        <div className="mx-auto flex max-w-[1240px] justify-center">
          <SideNav />
          <main
            id="main"
            tabIndex={-1}
            className="min-h-dvh w-full min-w-0 max-w-2xl px-4 pb-28 pt-4 outline-none lg:border-x lg:border-line lg:px-8 lg:pb-12"
          >
            <DemoPageLabel />
            {children}
            <AudioSpacer />
          </main>
          <RightRail />
        </div>
        <NotFinishedNotice />
        <MiniPlayer />
        <BottomNav />
        <SignInToSave />
      </AuthorPostsProvider>
      </HighlightsProvider>
      </AudioProvider>
      </SocialProvider>
    </LibraryProvider>
  );
}
