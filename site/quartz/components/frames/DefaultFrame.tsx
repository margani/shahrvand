import { PageFrame, PageFrameProps } from "./types"
import HeaderConstructor from "../Header"
import { Home, TopicHead, TopicNav, TopNav, isFa, isHome } from "../roadmap"

const Header = HeaderConstructor()

/**
 * The default page frame, in the path-first design (#20). The "left sidebar" is the top bar: it keeps
 * its class names because the language switch, search and dark mode scripts look for them.
 */
export const DefaultFrame: PageFrame = {
  name: "default",
  render({
    componentData,
    header,
    beforeBody,
    pageBody: Content,
    afterBody,
    left,
    right,
    footer,
    sidebars,
  }: PageFrameProps) {
    // A render with no page data (the frame's own tests) gets the plain frame.
    const slug = (componentData.fileData?.slug ?? "") as string
    const home = isHome(slug)
    const fa = isFa(slug)
    // The brand comes first, then the site links, then search and the switches: the order on screen,
    // so that Tab moves along the bar instead of jumping back.
    const [Brand, ...tools] = left
    const side = home ? [] : right
    return (
      <>
        {slug && (
          <a class="ps-skip" href="#ps-main" data-en="Skip to content" data-fa="رفتن به متن">
            {fa ? "رفتن به متن" : "Skip to content"}
          </a>
        )}
        <div class="left sidebar" data-sidebar-mode={sidebars?.left ?? "fit"} role="banner">
          {Brand && <Brand {...componentData} />}
          {slug && <TopNav {...componentData} />}
          {tools.map((BodyComponent) => (
            <BodyComponent {...componentData} />
          ))}
        </div>
        <main id="ps-main" tabIndex={-1} class={home ? "center rm-is-home" : "center"}>
          {home ? (
            <Home {...componentData} />
          ) : (
            <>
              <div class="page-header">
                <Header {...componentData}>
                  {header.map((HeaderComponent) => (
                    <HeaderComponent {...componentData} />
                  ))}
                </Header>
                <div class="popover-hint">
                  {beforeBody.map((BodyComponent) => (
                    <BodyComponent {...componentData} />
                  ))}
                </div>
              </div>
              {slug && <TopicHead {...componentData} />}
              <Content {...componentData} />
              {slug && <TopicNav {...componentData} />}
              <div class="page-footer">
                {afterBody.map((BodyComponent) => (
                  <BodyComponent {...componentData} />
                ))}
              </div>
            </>
          )}
        </main>
        <div
          class="right sidebar"
          data-sidebar-mode={sidebars?.right ?? "fit"}
          role={side.length ? "complementary" : undefined}
          aria-label={side.length ? (fa ? "دربارهٔ این صفحه" : "About this page") : undefined}
        >
          {side.map((BodyComponent) => (
            <BodyComponent {...componentData} />
          ))}
        </div>
        {footer.map((FooterComponent) => (
          <FooterComponent {...componentData} />
        ))}
      </>
    )
  },
}
