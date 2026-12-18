import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/manrope/index.css";
import "./styles.css";
export const metadata = {
  title: "Northbank · Course recovery",
  description:
    "A simulated short-course checkout and enrolment recovery workspace.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-AU">
      <body>{children}</body>
    </html>
  );
}
