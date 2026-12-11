# Review a completed change

Read the original request and the changed code. Follow the path a user or caller would take. Check what happens with an empty input, a failed operation, or an older saved value when relevant.

For each issue, give the location, the input or action that triggers it, the expected behavior and the observed consequence. Check whether another part of the code already handles it. Cite the file you inspected. Separate a missing test from a confirmed defect.

Report the most consequential findings first. If you found none, name the scope you inspected and any remaining uncertainty. The Worker owns changes and retesting.
