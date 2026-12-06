import { redirect } from "next/navigation";

export default function SwaggerUiRedirectPage() {
  redirect("/swagger-ui/index.html");
}
